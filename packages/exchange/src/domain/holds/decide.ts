import type { Hold, ReversalReason, TargetKind } from './hold.ts';

export type Verdict =
  | { readonly kind: 'verified' }
  | { readonly kind: 'not_following'; readonly listExhausted: boolean; readonly confirmed: boolean }
  | { readonly kind: 'private' }
  | { readonly kind: 'not_found'; readonly confirmed: boolean }
  | { readonly kind: 'source_error' };

export interface DecisionPolicy {
  readonly extensionStepMs: number;
  readonly maxExtensionMs: number;
  readonly backoffMs: number;
  readonly outageRelease: 'release' | 'hold';
}

export type Decision =
  | { readonly kind: 'continue'; readonly hold: Hold; readonly recordsCheck: boolean }
  | { readonly kind: 'release'; readonly reason: 'verified' | 'unverified_cap' }
  | { readonly kind: 'reverse'; readonly reason: ReversalReason };

const unmetReasons: Record<TargetKind, ReversalReason> = {
  follow: 'unfollowed',
  like: 'unliked',
  comment: 'comment_removed',
};

const nextPlanned = (hold: Hold, now: number): number =>
  hold.plannedChecks.find((instant) => instant > now) ?? hold.endsAt;

const waiting = (hold: Hold, nextCheckAt: number, recordsCheck: boolean): Decision => ({
  kind: 'continue',
  hold: { ...hold, nextCheckAt, checksDone: hold.checksDone + (recordsCheck ? 1 : 0) },
  recordsCheck,
});

const withoutAnswer = (
  hold: Hold,
  now: number,
  policy: DecisionPolicy,
  recordsCheck: boolean,
): Decision =>
  now >= hold.endsAt + policy.maxExtensionMs && policy.outageRelease === 'release'
    ? { kind: 'release', reason: 'unverified_cap' }
    : waiting(hold, now + policy.backoffMs, recordsCheck);

export const decideAfterCheck = (
  hold: Hold,
  verdict: Verdict,
  now: number,
  policy: DecisionPolicy,
): Decision => {
  switch (verdict.kind) {
    case 'verified': {
      if (now >= hold.endsAt) return { kind: 'release', reason: 'verified' };
      return waiting({ ...hold, blockedReason: null }, nextPlanned(hold, now), true);
    }
    case 'not_following':
      return verdict.listExhausted && verdict.confirmed
        ? { kind: 'reverse', reason: unmetReasons[hold.kind] }
        : withoutAnswer(hold, now, policy, true);
    case 'not_found':
      return verdict.confirmed
        ? { kind: 'reverse', reason: 'account_gone' }
        : withoutAnswer(hold, now, policy, true);
    case 'private': {
      const deadline = hold.endsAt + policy.maxExtensionMs;
      if (now >= deadline) return { kind: 'reverse', reason: 'unverifiable' };
      const retryAt = Math.min(now + policy.extensionStepMs, deadline);
      return waiting({ ...hold, blockedReason: 'private', extendedUntil: retryAt }, retryAt, true);
    }
    case 'source_error':
      return withoutAnswer(hold, now, policy, false);
  }
};
