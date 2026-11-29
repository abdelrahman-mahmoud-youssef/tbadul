import { planChecks, type PlanPolicy, type Random } from './plan.ts';

export const targetKinds = ['follow', 'like', 'comment'] as const;
export type TargetKind = (typeof targetKinds)[number];

export const reversalReasons = [
  'unfollowed',
  'unliked',
  'comment_removed',
  'account_gone',
  'advertiser_rejected',
  'unverifiable',
  'admin',
] as const;
export type ReversalReason = (typeof reversalReasons)[number];

export type ResolutionReason = 'verified' | 'unverified_cap' | ReversalReason;

export type HoldState = 'holding' | 'released' | 'reversed';

export interface Hold {
  readonly id: string;
  readonly reservationId: string;
  readonly userId: string;
  readonly campaignId: string;
  readonly targetId: string;
  readonly kind: TargetKind;
  readonly performerPlatformAccountId: string;
  readonly rewardMinor: bigint;
  readonly feeMinor: bigint;
  readonly state: HoldState;
  readonly startsAt: number;
  readonly endsAt: number;
  readonly plannedChecks: readonly number[];
  readonly nextCheckAt: number;
  readonly checksDone: number;
  readonly blockedReason: 'private' | null;
  readonly extendedUntil: number | null;
  readonly resolvedAt: number | null;
  readonly resolutionReason: ResolutionReason | null;
}

export const resolve = (
  hold: Hold,
  state: 'released' | 'reversed',
  reason: ResolutionReason,
  now: number,
): Hold => ({ ...hold, state, resolvedAt: now, resolutionReason: reason });

export interface HoldDraft {
  readonly id: string;
  readonly reservationId: string;
  readonly userId: string;
  readonly campaignId: string;
  readonly targetId: string;
  readonly kind: TargetKind;
  readonly performerPlatformAccountId: string;
  readonly rewardMinor: bigint;
  readonly feeMinor: bigint;
  readonly startsAt: number;
}

export type PlannedHold = Omit<Hold, 'id'>;

export const planHold = (
  draft: Omit<HoldDraft, 'id'>,
  policy: PlanPolicy,
  random: Random,
): PlannedHold => {
  const plannedChecks = planChecks(draft.startsAt, policy, random);
  return {
    ...draft,
    state: 'holding',
    endsAt: draft.startsAt + policy.holdPeriodMs,
    plannedChecks,
    nextCheckAt: plannedChecks[0] ?? draft.startsAt + policy.holdPeriodMs,
    checksDone: 0,
    blockedReason: null,
    extendedUntil: null,
    resolvedAt: null,
    resolutionReason: null,
  };
};

export const openHold = (draft: HoldDraft, policy: PlanPolicy, random: Random): Hold => ({
  ...planHold(draft, policy, random),
  id: draft.id,
});
