import type { Clock } from '@engagement-exchange/verification';
import type { StrikeRecord, TrustScope } from '../../ports/trust/trust-store.ts';
import type { UnitOfWork } from '../../ports/unit-of-work.ts';

export interface TrustPolicy {
  readonly freezeThreshold: number;
  readonly strikeWindowMs: number;
}

export interface TrustDeps {
  readonly unitOfWork: UnitOfWork<TrustScope>;
  readonly clock: Clock;
  readonly policy: TrustPolicy;
}

export interface ManualCredit {
  readonly reference: string;
  readonly userId: string;
  readonly amountMinor: bigint;
  readonly memo: string;
  readonly actorUserId: string;
}

export type CreditError =
  { readonly kind: 'insufficient_funds' } | { readonly kind: 'zero_amount' };

export const strikeReason = 'strikes_in_window';

export const trustWith = (deps: TrustDeps) => ({
  recordStrike: (strike: Omit<StrikeRecord, 'at'>) =>
    deps.unitOfWork.run(async ({ trust }) => {
      const at = deps.clock.now();
      await trust.lockUser(strike.userId);
      const recorded = await trust.recordStrike({ ...strike, at });
      const counted = await trust.strikesSince(strike.userId, at - deps.policy.strikeWindowMs);
      const frozen =
        counted >= deps.policy.freezeThreshold &&
        (await trust.freeze(strike.userId, strikeReason, at));
      return { recorded, frozen };
    }),

  freeze: (userId: string, reason: string) =>
    deps.unitOfWork.run(async ({ trust }) => {
      await trust.lockUser(userId);
      return trust.freeze(userId, reason, deps.clock.now());
    }),

  lift: (userId: string, liftedBy: string) =>
    deps.unitOfWork.run(({ trust }) => trust.lift(userId, liftedBy, deps.clock.now())),

  summary: (userId: string) =>
    deps.unitOfWork.run(async ({ trust }) => ({
      strikes: await trust.strikes(userId),
      freeze: await trust.activeFreeze(userId),
    })),

  credit: (credit: ManualCredit) =>
    deps.unitOfWork.run(async ({ ledger }) => {
      if (credit.amountMinor === 0n)
        return { ok: false as const, error: { kind: 'zero_amount' as const } };
      const posted = await ledger.postEntry({
        idempotencyKey: `adjust:${credit.reference}`,
        kind: 'adjust',
        ref: { type: 'user', id: credit.userId },
        currency: 'EGP',
        actorUserId: credit.actorUserId,
        memo: { note: credit.memo },
        postings: [
          {
            account: { kind: 'provider_clearing', provider: 'manual' },
            minor: -credit.amountMinor,
          },
          { account: { kind: 'user_wallet', userId: credit.userId }, minor: credit.amountMinor },
        ],
      });
      return posted.ok
        ? { ok: true as const, value: posted.value.id }
        : { ok: false as const, error: { kind: 'insufficient_funds' as const } };
    }),
});
