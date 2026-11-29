import type { Performer, TaskTarget } from './reservation.ts';

export type NotEligibleReason =
  | 'own_target'
  | 'other_platform'
  | 'following_hidden'
  | 'likes_hidden'
  | 'no_handle'
  | 'throttled'
  | 'unsupported_kind'
  | 'private'
  | 'not_found';

export type Refusal =
  | { readonly kind: 'task_unavailable' }
  | { readonly kind: 'target_full' }
  | { readonly kind: 'not_eligible'; readonly reason: NotEligibleReason }
  | { readonly kind: 'daily_limit_reached'; readonly retryAt: number };

export interface ReversalRecord {
  readonly resolved: number;
  readonly reversed: number;
}

export interface EligibilityPolicy {
  readonly dailyTaskCap: number;
  readonly throttleRate: number;
  readonly throttleMinSample: number;
}

export interface EligibilityInput {
  readonly target: TaskTarget;
  readonly performer: Performer;
  readonly callerPlatformAccountIds: readonly string[];
  readonly completedToday: number;
  readonly reversals: ReversalRecord;
  readonly now: number;
}

const dayMs = 86_400_000;

export const startOfDay = (now: number): number => now - (now % dayMs);

const throttled = ({ resolved, reversed }: ReversalRecord, policy: EligibilityPolicy): boolean =>
  resolved >= policy.throttleMinSample && reversed / resolved > policy.throttleRate;

const ownTarget = (input: EligibilityInput): boolean =>
  input.target.advertiserUserId === input.performer.userId ||
  (input.target.account !== null &&
    input.callerPlatformAccountIds.includes(input.target.account.platformAccountId));

const visibilityRefusal = (input: EligibilityInput): Refusal | undefined => {
  const { target, performer } = input;
  if (target.kind === 'follow' && performer.followingVisible === false) {
    return { kind: 'not_eligible', reason: 'following_hidden' };
  }
  if (target.kind === 'like' && performer.likesVisible !== true) {
    return { kind: 'not_eligible', reason: 'likes_hidden' };
  }
  return undefined;
};

export const refusalFor = (
  input: EligibilityInput,
  policy: EligibilityPolicy,
): Refusal | undefined => {
  const { target, performer } = input;
  if (target.campaignState !== 'active') return { kind: 'task_unavailable' };
  if (target.kind === 'comment') return { kind: 'not_eligible', reason: 'unsupported_kind' };
  if (target.slotsOpen <= 0) return { kind: 'target_full' };
  if (!Object.is(performer.platform, target.platform)) {
    return { kind: 'not_eligible', reason: 'other_platform' };
  }
  if (performer.handle === null) return { kind: 'not_eligible', reason: 'no_handle' };
  if (ownTarget(input)) return { kind: 'not_eligible', reason: 'own_target' };
  const hidden = visibilityRefusal(input);
  if (hidden !== undefined) return hidden;
  if (input.completedToday >= policy.dailyTaskCap) {
    return { kind: 'daily_limit_reached', retryAt: startOfDay(input.now) + dayMs };
  }
  if (throttled(input.reversals, policy)) return { kind: 'not_eligible', reason: 'throttled' };
  return undefined;
};
