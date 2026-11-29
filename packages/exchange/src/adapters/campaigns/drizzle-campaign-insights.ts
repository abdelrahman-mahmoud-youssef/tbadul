import { campaignTargets, holds, platformAccounts, reservations } from '@engagement-exchange/db';
import type { Executor } from '@engagement-exchange/ledger';
import type { AccountId, Handle } from '@engagement-exchange/verification';
import { and, count, desc, eq, lt } from 'drizzle-orm';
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

const none: TargetProgress = { reserved: 0, held: 0, released: 0, reversed: 0 };

export const drizzleCampaignInsights = (db: Executor) => ({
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
