import { campaignTargets, holds, platformAccounts, reservations } from '@engagement-exchange/db';
import type { Executor } from '@engagement-exchange/ledger';
import type { AccountId, Handle } from '@engagement-exchange/verification';
import { and, count, desc, eq, lt, sql } from 'drizzle-orm';
import type { HoldState } from '../../domain/holds/hold.ts';
import type { PlatformAccountIds } from '../../ports/campaigns/platform-account-ids.ts';
import { holdOf } from '../holds/drizzle-hold-repository.ts';

export interface TargetProgress {
  readonly reserved: number;
  readonly held: number;
  readonly released: number;
  readonly reversed: number;
}

export interface CampaignHoldFilter {
  readonly campaignId: string;
  readonly state?: HoldState;
  readonly limit: number;
  readonly before?: string;
}

export interface AnalyticsDay {
  readonly day: string;
  readonly delivered: number;
  readonly released: number;
  readonly reversed: number;
}

export interface CampaignAnalytics {
  readonly delivered: number;
  readonly holding: number;
  readonly released: number;
  readonly reversed: number;
  readonly spentMinor: bigint;
  readonly refundedMinor: bigint;
  readonly days: readonly AnalyticsDay[];
}

const none: TargetProgress = { reserved: 0, held: 0, released: 0, reversed: 0 };

export const drizzleCampaignInsights = (db: Executor) => ({
  analytics: async (campaignId: string, days: number): Promise<CampaignAnalytics> => {
    const totals = await db.execute<{
      delivered: string;
      holding: string;
      released: string;
      reversed: string;
      spent: string;
      refunded: string;
    }>(sql`
      select
        count(*) as delivered,
        count(*) filter (where state = 'holding') as holding,
        count(*) filter (where state = 'released') as released,
        count(*) filter (where state = 'reversed') as reversed,
        coalesce(sum(reward_minor + fee_minor) filter (where state = 'released'), 0) as spent,
        (select coalesce(sum(p.amount), 0)
          from ledger_entries e
          join ledger_postings p on p.entry_id = e.id
          join ledger_accounts a on a.id = p.account_id
          where e.kind in ('cancel_refund', 'sweep') and e.ref_type = 'campaign'
            and e.ref_id = ${campaignId} and a.kind in ('user_wallet', 'user_campaign')) as refunded
      from holds where campaign_id = ${campaignId}`);
    const series = await db.execute<{
      day: string;
      delivered: string;
      released: string;
      reversed: string;
    }>(sql`
      with events as (
        select date_trunc('day', starts_at) as day, 1 as delivered, 0 as released, 0 as reversed
        from holds where campaign_id = ${campaignId}
        union all
        select date_trunc('day', resolved_at), 0,
          (state = 'released')::int, (state = 'reversed')::int
        from holds where campaign_id = ${campaignId} and resolved_at is not null
      )
      select to_char(day, 'YYYY-MM-DD') as day, sum(delivered) as delivered,
        sum(released) as released, sum(reversed) as reversed
      from events group by day order by day desc limit ${days}`);
    const row = totals.rows[0];
    return {
      delivered: Number(row?.delivered ?? 0),
      holding: Number(row?.holding ?? 0),
      released: Number(row?.released ?? 0),
      reversed: Number(row?.reversed ?? 0),
      spentMinor: BigInt(row?.spent ?? 0),
      refundedMinor: BigInt(row?.refunded ?? 0),
      days: series.rows
        .map((day) => ({
          day: day.day,
          delivered: Number(day.delivered),
          released: Number(day.released),
          reversed: Number(day.reversed),
        }))
        .reverse(),
    };
  },

  progress: async (campaignId: string): Promise<ReadonlyMap<string, TargetProgress>> => {
    const rows = await db
      .select({ targetId: reservations.targetId, state: reservations.state, total: count() })
      .from(reservations)
      .innerJoin(campaignTargets, eq(campaignTargets.id, reservations.targetId))
      .where(eq(campaignTargets.campaignId, campaignId))
      .groupBy(reservations.targetId, reservations.state);
    const progress = new Map<string, TargetProgress>();
    for (const { targetId, state, total } of rows) {
      if (state === 'expired' || state === 'cancelled') continue;
      const current = progress.get(targetId) ?? none;
      progress.set(targetId, { ...current, [state]: total });
    }
    return progress;
  },

  handles: async (campaignId: string): Promise<ReadonlyMap<string, string>> => {
    const rows = await db
      .select({ targetId: campaignTargets.id, handle: platformAccounts.handle })
      .from(campaignTargets)
      .innerJoin(platformAccounts, eq(platformAccounts.id, campaignTargets.targetAccountId))
      .where(eq(campaignTargets.campaignId, campaignId));
    return new Map(
      rows.flatMap(({ targetId, handle }) => (handle === null ? [] : [[targetId, handle]])),
    );
  },

  holds: async ({ campaignId, state, limit, before }: CampaignHoldFilter) => {
    const rows = await db
      .select({ hold: holds, kind: campaignTargets.kind })
      .from(holds)
      .innerJoin(campaignTargets, eq(campaignTargets.id, holds.targetId))
      .where(
        and(
          eq(holds.campaignId, campaignId),
          state === undefined ? undefined : eq(holds.state, state),
          before === undefined ? undefined : lt(holds.id, before),
        ),
      )
      .orderBy(desc(holds.id))
      .limit(limit);
    return rows.map((row) => holdOf(row.hold, row.kind));
  },
});

export const drizzlePlatformAccountIds = (db: Executor): PlatformAccountIds => ({
  idOf: async (account: AccountId, handle: Handle) => {
    await db
      .insert(platformAccounts)
      .values({
        platform: account.platform,
        externalId: account.value,
        handle: handle.value,
        handleSeenAt: new Date(),
      })
      .onConflictDoNothing();
    const [row] = await db
      .select({ id: platformAccounts.id })
      .from(platformAccounts)
      .where(
        and(
          eq(platformAccounts.platform, account.platform),
          eq(platformAccounts.externalId, account.value),
        ),
      );
    if (row === undefined) throw new Error('platform account not stored');
    return row.id;
  },
});
