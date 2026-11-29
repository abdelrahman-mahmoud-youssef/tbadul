import { campaigns, campaignTargets, holds, reservations } from '@engagement-exchange/db';
import type { Executor } from '@engagement-exchange/ledger';
import { and, count, desc, eq, inArray, isNotNull, lt, lte, sql } from 'drizzle-orm';
import type { Campaign, Target, TargetDraft } from '../../domain/campaigns/campaign.ts';
import type {
  CampaignActivity,
  CampaignRepository,
} from '../../ports/campaigns/campaign-repository.ts';

type CampaignRow = typeof campaigns.$inferSelect;
type TargetRow = typeof campaignTargets.$inferSelect;

const instant = (value: Date | null): number | null => (value === null ? null : value.getTime());

const date = (value: number | null): Date | null => (value === null ? null : new Date(value));

const targetOf = (row: TargetRow): Target => ({
  id: row.id,
  kind: row.kind,
  targetAccountId: row.targetAccountId,
  contentId: row.contentId,
  contentUrl: row.contentUrl,
  companionOfTargetId: row.companionOfTargetId,
  slotsTotal: row.slotsTotal,
  slotsTaken: row.slotsTaken,
  rewardMinor: row.rewardMinor,
  feeMinor: row.feeMinor,
});

const campaignOf = (row: CampaignRow, targets: readonly TargetRow[]): Campaign => ({
  id: row.id,
  advertiserUserId: row.advertiserUserId,
  platform: row.platform,
  title: row.title,
  state: row.state,
  currency: row.currency,
  budgetMinor: row.budgetMinor,
  fundedAt: instant(row.fundedAt),
  endsAt: instant(row.endsAt),
  cancelledAt: instant(row.cancelledAt),
  suspendedReason: row.suspendedReason,
  version: row.version,
  createdAt: row.createdAt.getTime(),
  targets: targets.map(targetOf),
});

export const drizzleCampaignRepository = (db: Executor): CampaignRepository => {
  const assemble = async (rows: readonly CampaignRow[]): Promise<readonly Campaign[]> => {
    if (rows.length === 0) return [];
    const targets = await db
      .select()
      .from(campaignTargets)
      .where(
        inArray(
          campaignTargets.campaignId,
          rows.map((row) => row.id),
        ),
      )
      .orderBy(campaignTargets.id);
    return rows.map((row) =>
      campaignOf(
        row,
        targets.filter((target) => target.campaignId === row.id),
      ),
    );
  };

  const insertTargets = async (
    campaignId: string,
    platform: Campaign['platform'],
    drafts: readonly TargetDraft[],
  ): Promise<void> => {
    const ids: string[] = [];
    for (const draft of drafts) {
      const [row] = await db
        .insert(campaignTargets)
        .values({
          campaignId,
          kind: draft.kind,
          platform,
          targetAccountId: draft.targetAccountId,
          contentId: draft.contentId,
          contentUrl: draft.contentUrl,
          companionOfTargetId:
            draft.companionOfIndex === null ? null : (ids[draft.companionOfIndex] ?? null),
          slotsTotal: draft.slotsTotal,
          rewardMinor: draft.rewardMinor,
          feeMinor: draft.feeMinor,
        })
        .returning({ id: campaignTargets.id });
      ids.push(row?.id ?? '');
    }
  };

  const load = async (id: string, locking: boolean): Promise<Campaign | undefined> => {
    const query = db.select().from(campaigns).where(eq(campaigns.id, id));
    const [row] = await (locking ? query.for('update') : query);
    if (row === undefined) return undefined;
    if (locking) {
      await db
        .select({ id: campaignTargets.id })
        .from(campaignTargets)
        .where(eq(campaignTargets.campaignId, id))
        .orderBy(campaignTargets.id)
        .for('update');
    }
    const [assembled] = await assemble([row]);
    return assembled;
  };

  const reload = async (id: string): Promise<Campaign> => {
    const campaign = await load(id, false);
    if (campaign === undefined) throw new Error('campaign missing');
    return campaign;
  };

  return {
    insert: async (draft) => {
      const [row] = await db
        .insert(campaigns)
        .values({
          advertiserUserId: draft.advertiserUserId,
          platform: draft.platform,
          title: draft.title,
          state: 'draft',
          currency: draft.currency,
          endsAt: date(draft.endsAt),
        })
        .returning();
      if (row === undefined) throw new Error('campaign not stored');
      await insertTargets(row.id, draft.platform, draft.targets);
      return reload(row.id);
    },

    find: (id) => load(id, false),

    lock: (id) => load(id, true),

    replaceTargets: async (id, drafts) => {
      const campaign = await reload(id);
      await db.delete(campaignTargets).where(eq(campaignTargets.campaignId, id));
      await insertTargets(id, campaign.platform, drafts);
      return reload(id);
    },

    save: async (campaign) => {
      const updated = await db
        .update(campaigns)
        .set({
          title: campaign.title,
          state: campaign.state,
          budgetMinor: campaign.budgetMinor,
          fundedAt: date(campaign.fundedAt),
          endsAt: date(campaign.endsAt),
          cancelledAt: date(campaign.cancelledAt),
          suspendedReason: campaign.suspendedReason,
          version: campaign.version + 1,
          updatedAt: sql`now()`,
        })
        .where(and(eq(campaigns.id, campaign.id), eq(campaigns.version, campaign.version)))
        .returning({ id: campaigns.id });
      if (updated.length === 0) throw new Error('campaign changed concurrently');
      if (campaign.state === 'cancelling') {
        for (const target of campaign.targets) {
          await db
            .update(campaignTargets)
            .set({ slotsTotal: target.slotsTotal })
            .where(eq(campaignTargets.id, target.id));
        }
      }
      return reload(campaign.id);
    },

    list: async ({ advertiserUserId, state, limit, before }) =>
      assemble(
        await db
          .select()
          .from(campaigns)
          .where(
            and(
              advertiserUserId === undefined
                ? undefined
                : eq(campaigns.advertiserUserId, advertiserUserId),
              state === undefined ? undefined : eq(campaigns.state, state),
              before === undefined ? undefined : lt(campaigns.id, before),
            ),
          )
          .orderBy(desc(campaigns.id))
          .limit(limit),
      ),

    endedBefore: async (now, limit) =>
      (
        await db
          .select({ id: campaigns.id })
          .from(campaigns)
          .where(
            and(
              inArray(campaigns.state, ['active', 'paused', 'suspended']),
              isNotNull(campaigns.endsAt),
              lte(campaigns.endsAt, new Date(now)),
            ),
          )
          .limit(limit)
      ).map((row) => row.id),
  };
};

export const drizzleCampaignActivity = (db: Executor): CampaignActivity => ({
  open: async (campaignId) => {
    const [reserved] = await db
      .select({ total: count() })
      .from(reservations)
      .innerJoin(campaignTargets, eq(campaignTargets.id, reservations.targetId))
      .where(and(eq(campaignTargets.campaignId, campaignId), eq(reservations.state, 'reserved')));
    const [holding] = await db
      .select({ total: count() })
      .from(holds)
      .where(and(eq(holds.campaignId, campaignId), eq(holds.state, 'holding')));
    return { reserved: reserved?.total ?? 0, holding: holding?.total ?? 0 };
  },
});
