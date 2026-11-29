import { randomUUID } from 'node:crypto';
import type { Campaign, TargetDraft } from '../../domain/campaigns/campaign.ts';
import type { CampaignRepository } from '../../ports/campaigns/campaign-repository.ts';

export interface InMemoryCampaignRepository extends CampaignRepository {
  readonly stored: () => readonly Campaign[];
  readonly takeSlot: (targetId: string) => void;
}

export const inMemoryCampaignRepository = (now: () => number): InMemoryCampaignRepository => {
  const campaigns = new Map<string, Campaign>();

  const targetsOf = (drafts: readonly TargetDraft[]) => {
    const ids = drafts.map(() => randomUUID());
    return drafts.map((draft, index) => {
      const { companionOfIndex, ...rest } = draft;
      return {
        ...rest,
        id: ids[index] ?? randomUUID(),
        companionOfTargetId: companionOfIndex === null ? null : (ids[companionOfIndex] ?? null),
        slotsTaken: 0,
      };
    });
  };

  const stored = (campaign: Campaign): Campaign => {
    campaigns.set(campaign.id, campaign);
    return campaign;
  };

  return {
    insert: (draft) =>
      Promise.resolve(
        stored({
          id: randomUUID(),
          advertiserUserId: draft.advertiserUserId,
          platform: draft.platform,
          title: draft.title,
          state: 'draft',
          currency: draft.currency,
          budgetMinor: null,
          fundedAt: null,
          endsAt: draft.endsAt,
          cancelledAt: null,
          suspendedReason: null,
          version: 0,
          createdAt: now(),
          targets: targetsOf(draft.targets),
        }),
      ),
    find: (id) => Promise.resolve(campaigns.get(id)),
    lock: (id) => Promise.resolve(campaigns.get(id)),
    replaceTargets: (id, drafts) => {
      const campaign = campaigns.get(id);
      if (campaign === undefined) throw new Error('campaign missing');
      return Promise.resolve(stored({ ...campaign, targets: targetsOf(drafts) }));
    },
    save: (campaign) => {
      const present = campaigns.get(campaign.id);
      if (present?.version !== campaign.version) throw new Error('campaign changed concurrently');
      return Promise.resolve(stored({ ...campaign, version: campaign.version + 1 }));
    },
    list: ({ advertiserUserId, state, limit, before }) =>
      Promise.resolve(
        [...campaigns.values()]
          .filter(
            (campaign) =>
              campaign.advertiserUserId === advertiserUserId &&
              (state === undefined || campaign.state === state) &&
              (before === undefined || campaign.id < before),
          )
          .reverse()
          .slice(0, limit),
      ),
    endedBefore: (at, limit) =>
      Promise.resolve(
        [...campaigns.values()]
          .filter(
            (campaign) =>
              ['active', 'paused', 'suspended'].includes(campaign.state) &&
              campaign.endsAt !== null &&
              campaign.endsAt <= at,
          )
          .slice(0, limit)
          .map((campaign) => campaign.id),
      ),
    stored: () => [...campaigns.values()],
    takeSlot: (targetId) => {
      for (const campaign of campaigns.values()) {
        campaigns.set(campaign.id, {
          ...campaign,
          targets: campaign.targets.map((target) =>
            target.id === targetId ? { ...target, slotsTaken: target.slotsTaken + 1 } : target,
          ),
        });
      }
    },
  };
};
