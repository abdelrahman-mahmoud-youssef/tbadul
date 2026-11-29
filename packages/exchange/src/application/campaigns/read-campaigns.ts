import { err, ok, type Result } from '@engagement-exchange/verification';
import type { Campaign } from '../../domain/campaigns/campaign.ts';
import type { CampaignListFilter } from '../../ports/campaigns/campaign-repository.ts';
import type { CampaignDeps, CampaignError } from './deps.ts';

export const readCampaignsWith = (deps: CampaignDeps) => ({
  get: (id: string, owner: string): Promise<Result<Campaign, CampaignError>> =>
    deps.unitOfWork.run(async ({ campaigns }) => {
      const found = await campaigns.find(id);
      return found?.advertiserUserId === owner ? ok(found) : err({ kind: 'not_found' });
    }),
  list: (filter: CampaignListFilter): Promise<readonly Campaign[]> =>
    deps.unitOfWork.run(({ campaigns }) => campaigns.list(filter)),
});
