import { inMemoryLedger, type InMemoryLedger } from '@engagement-exchange/ledger';
import { manualClock, type ManualClock } from '@engagement-exchange/verification/testing';
import {
  inMemoryCampaignRepository,
  type InMemoryCampaignRepository,
} from '../../adapters/campaigns/in-memory-campaign-repository.ts';
import type { CampaignDeps } from '../../application/campaigns/deps.ts';
import type { CampaignScope } from '../../ports/campaigns/campaign-repository.ts';
import type { NotificationDraft } from '../../ports/notifications/notifier.ts';
import type { Transactional } from '../../ports/unit-of-work.ts';

export interface CampaignWorld {
  readonly deps: CampaignDeps;
  readonly clock: ManualClock;
  readonly ledger: InMemoryLedger;
  readonly campaigns: InMemoryCampaignRepository;
  readonly open: { reserved: number; holding: number };
  readonly notified: readonly NotificationDraft[];
}

export const campaignWorld = (): CampaignWorld => {
  const clock = manualClock(Date.UTC(2026, 0, 1));
  const ledger = inMemoryLedger(() => clock.now());
  const campaigns = inMemoryCampaignRepository(() => clock.now());
  const open = { reserved: 0, holding: 0 };
  const notified: NotificationDraft[] = [];
  const scope: CampaignScope & Transactional = {
    campaigns,
    activity: { open: () => Promise.resolve(open) },
    ledger,
    notifier: {
      notify: (draft) => {
        notified.push(draft);
        return Promise.resolve();
      },
    },
  };
  return {
    clock,
    ledger,
    campaigns,
    open,
    notified,
    deps: {
      unitOfWork: { run: (work) => work(scope) },
      clock,
      pricing: {
        feeRateBps: 2000n,
        feeMinMinor: 100n,
        rewardMinMinor: { follow: 50n, like: 25n, comment: 100n },
      },
    },
  };
};
