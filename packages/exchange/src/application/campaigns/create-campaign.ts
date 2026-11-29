import type { Platform } from '@engagement-exchange/verification';
import { err, ok, type Result } from '@engagement-exchange/verification';
import type { Campaign, TargetDraft } from '../../domain/campaigns/campaign.ts';
import { feeFor, type PricingRule } from '../../domain/campaigns/pricing.ts';
import type { CampaignDeps, CampaignError } from './deps.ts';
import { owned } from './settle.ts';

export type TargetSpec = {
  readonly slots: number;
  readonly rewardMinor?: bigint;
} & (
  | { readonly kind: 'follow'; readonly targetAccountId: string }
  | {
      readonly kind: 'like' | 'comment';
      readonly contentId: string;
      readonly contentUrl: string;
    }
);

export interface CampaignSpec {
  readonly advertiserUserId: string;
  readonly platform: Platform;
  readonly title: string;
  readonly endsAt: number | null;
  readonly targets: readonly TargetSpec[];
}

export interface CampaignChanges {
  readonly title?: string;
  readonly endsAt?: number | null;
  readonly targets?: readonly TargetSpec[];
}

const draftOf = (spec: TargetSpec, pricing: PricingRule): TargetDraft => {
  const rewardMinor = spec.rewardMinor ?? pricing.rewardMinMinor[spec.kind];
  return {
    kind: spec.kind,
    targetAccountId: spec.kind === 'follow' ? spec.targetAccountId : null,
    contentId: spec.kind === 'follow' ? null : spec.contentId,
    contentUrl: spec.kind === 'follow' ? null : spec.contentUrl,
    companionOfIndex: null,
    slotsTotal: spec.slots,
    rewardMinor,
    feeMinor: feeFor(rewardMinor, pricing),
  };
};

const issuesOf = (
  specs: readonly TargetSpec[],
  endsAt: number | null | undefined,
  now: number,
  pricing: PricingRule,
): readonly string[] => [
  ...specs.flatMap((spec, index) =>
    spec.rewardMinor !== undefined && spec.rewardMinor < pricing.rewardMinMinor[spec.kind]
      ? [`targets.${String(index)}.reward_below_minimum`]
      : [],
  ),
  ...(typeof endsAt === 'number' && endsAt <= now ? ['ends_at_in_the_past'] : []),
];

export const createCampaignWith =
  (deps: CampaignDeps) =>
  (spec: CampaignSpec): Promise<Result<Campaign, CampaignError>> =>
    deps.unitOfWork.run(async ({ campaigns }) => {
      const issues = issuesOf(spec.targets, spec.endsAt, deps.clock.now(), deps.pricing);
      if (issues.length > 0) return err({ kind: 'invalid', issues });
      return ok(
        await campaigns.insert({
          advertiserUserId: spec.advertiserUserId,
          platform: spec.platform,
          title: spec.title,
          currency: 'EGP',
          endsAt: spec.endsAt,
          targets: spec.targets.map((target) => draftOf(target, deps.pricing)),
        }),
      );
    });

export const editCampaignWith =
  (deps: CampaignDeps) =>
  (id: string, owner: string, changes: CampaignChanges): Promise<Result<Campaign, CampaignError>> =>
    deps.unitOfWork.run(async (scope) => {
      const found = await owned(scope, id, owner);
      if (!found.ok) return found;
      if (found.value.state !== 'draft') {
        return err({ kind: 'invalid_state', state: found.value.state });
      }
      const issues = issuesOf(
        changes.targets ?? [],
        changes.endsAt,
        deps.clock.now(),
        deps.pricing,
      );
      if (issues.length > 0) return err({ kind: 'invalid', issues });
      const edited = await scope.campaigns.save({
        ...found.value,
        title: changes.title ?? found.value.title,
        endsAt: changes.endsAt === undefined ? found.value.endsAt : changes.endsAt,
      });
      return ok(
        changes.targets === undefined
          ? edited
          : await scope.campaigns.replaceTargets(
              id,
              changes.targets.map((target) => draftOf(target, deps.pricing)),
            ),
      );
    });
