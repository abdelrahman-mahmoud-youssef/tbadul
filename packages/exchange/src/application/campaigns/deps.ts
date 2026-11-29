import type { Clock } from '@engagement-exchange/verification';
import type { PricingRule } from '../../domain/campaigns/pricing.ts';
import type { CampaignState } from '../../domain/campaigns/campaign.ts';
import type { CampaignScope } from '../../ports/campaigns/campaign-repository.ts';
import type { UnitOfWork } from '../../ports/unit-of-work.ts';

export interface CampaignDeps {
  readonly unitOfWork: UnitOfWork<CampaignScope>;
  readonly clock: Clock;
  readonly pricing: PricingRule;
}

export type CampaignError =
  | { readonly kind: 'not_found' }
  | { readonly kind: 'invalid_state'; readonly state: CampaignState }
  | { readonly kind: 'invalid'; readonly issues: readonly string[] }
  | {
      readonly kind: 'insufficient_funds';
      readonly requiredMinor: bigint;
      readonly availableMinor: bigint;
    }
  | { readonly kind: 'ended' };
