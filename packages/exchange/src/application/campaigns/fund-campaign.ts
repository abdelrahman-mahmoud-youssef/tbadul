import { err, ok, type Result } from '@engagement-exchange/verification';
import type { Campaign } from '../../domain/campaigns/campaign.ts';
import { campaignBalanceOf } from '../../domain/wallet/wallets.ts';
import { fund } from '../../domain/campaigns/transitions.ts';
import type { CampaignDeps, CampaignError } from './deps.ts';
import { owned, transitioned } from './settle.ts';

export const fundCampaignWith =
  (deps: CampaignDeps) =>
  (id: string, owner: string): Promise<Result<Campaign, CampaignError>> =>
    deps.unitOfWork.run(async (scope) => {
      const found = await owned(scope, id, owner);
      if (!found.ok) return found;
      if (found.value.fundedAt !== null) return ok(found.value);
      const funded = transitioned(fund(found.value, deps.clock.now()));
      if (!funded.ok) return funded;
      const budget = funded.value.budgetMinor ?? 0n;
      const posted = await scope.ledger.postEntry({
        idempotencyKey: `fund:${id}`,
        kind: 'fund',
        ref: { type: 'campaign', id },
        currency: funded.value.currency,
        postings: [
          { account: campaignBalanceOf(owner), minor: -budget },
          { account: { kind: 'campaign_escrow', campaignId: id }, minor: budget },
        ],
      });
      if (!posted.ok) {
        const available = await scope.ledger.balanceOf(
          campaignBalanceOf(owner),
          funded.value.currency,
        );
        return err({
          kind: 'insufficient_funds',
          requiredMinor: budget,
          availableMinor: available.minor,
        });
      }
      return ok(await scope.campaigns.save(funded.value));
    });
