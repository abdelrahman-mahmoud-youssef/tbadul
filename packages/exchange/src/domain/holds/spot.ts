import type { Verdict } from './decide.ts';
import type { Hold, ResolutionReason, TargetKind } from './hold.ts';
import type { Random } from './plan.ts';

export type Violation =
  'unfollowed_after_hold' | 'unliked_after_hold' | 'comment_removed_after_hold';

export type CheckOutcome = 'verified' | 'not_following' | 'private' | 'not_found' | 'inconclusive';

export interface SpotPolicy {
  readonly rate: number;
  readonly windowMs: number;
  readonly backoffMs: number;
}

export type SpotDecision =
  | { readonly kind: 'done'; readonly violation?: Violation }
  | { readonly kind: 'retry'; readonly at: number };

const violations: Record<TargetKind, Violation> = {
  follow: 'unfollowed_after_hold',
  like: 'unliked_after_hold',
  comment: 'comment_removed_after_hold',
};

const settledNegative = (verdict: Verdict): boolean =>
  verdict.kind === 'not_following' && verdict.listExhausted && verdict.confirmed;

export const outcomeOf = (verdict: Verdict): CheckOutcome | undefined => {
  switch (verdict.kind) {
    case 'verified':
    case 'private':
      return verdict.kind;
    case 'not_following':
      return settledNegative(verdict) ? 'not_following' : 'inconclusive';
    case 'not_found':
      return verdict.confirmed ? 'not_found' : 'inconclusive';
    case 'source_error':
      return undefined;
  }
};

export const violationOf = (kind: TargetKind, verdict: Verdict): Violation | undefined =>
  settledNegative(verdict) ? violations[kind] : undefined;

export const spotAfterRelease = (
  reason: Extract<ResolutionReason, 'verified' | 'unverified_cap'>,
  now: number,
  policy: SpotPolicy,
  random: Random,
): number | null => {
  if (reason === 'unverified_cap') return now + policy.backoffMs;
  return random() < policy.rate ? now + Math.floor(random() * policy.windowMs) : null;
};

export const decideSpot = (
  hold: Hold,
  verdict: Verdict,
  now: number,
  policy: SpotPolicy,
): SpotDecision => {
  const violation = violationOf(hold.kind, verdict);
  if (violation !== undefined) return { kind: 'done', violation };
  if (verdict.kind === 'verified' || (verdict.kind === 'not_found' && verdict.confirmed)) {
    return { kind: 'done' };
  }
  const retryAt = now + policy.backoffMs;
  return retryAt > (hold.resolvedAt ?? now) + policy.windowMs
    ? { kind: 'done' }
    : { kind: 'retry', at: retryAt };
};
