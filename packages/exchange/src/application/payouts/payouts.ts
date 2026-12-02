import { err, ok, type Clock, type Result } from '@engagement-exchange/verification';
import type {
  Decision,
  Payout,
  PayoutChannel,
  PayoutListFilter,
  PayoutScope,
} from '../../ports/payouts/payout-store.ts';
import type { TrustScope } from '../../ports/trust/trust-store.ts';
import type { UnitOfWork } from '../../ports/unit-of-work.ts';

export interface PayoutPolicy {
  readonly minimumMinor: bigint;
  readonly destinationDelayMs: number;
}

export interface PayoutDeps {
  readonly unitOfWork: UnitOfWork<PayoutScope & TrustScope>;
  readonly clock: Clock;
  readonly policy: PayoutPolicy;
}

export interface WithdrawalRequest {
  readonly userId: string;
  readonly amountMinor: bigint;
  readonly channel: PayoutChannel;
  readonly destination: string;
}

export type PayoutError =
  | { readonly kind: 'withdrawals_frozen' }
  | { readonly kind: 'payout_below_minimum'; readonly minimumMinor: bigint }
  | { readonly kind: 'payout_open' }
  | { readonly kind: 'destination_not_ready'; readonly usableAt: number }
  | {
      readonly kind: 'insufficient_funds';
      readonly requiredMinor: bigint;
      readonly availableMinor: bigint;
    }
  | { readonly kind: 'payout_not_found' }
  | { readonly kind: 'payout_not_open'; readonly state: Payout['state'] };

const keyOf = (decision: Decision) =>
  decision.state === 'settled' ? 'payout_settle' : 'payout_fail';

export const payoutsWith = (deps: PayoutDeps) => ({
  request: (request: WithdrawalRequest): Promise<Result<Payout, PayoutError>> =>
    deps.unitOfWork.run(async ({ trust, payouts, ledger }) => {
      const now = deps.clock.now();
      await trust.lockUser(request.userId);
      if ((await trust.activeFreeze(request.userId)) !== undefined) {
        return err({ kind: 'withdrawals_frozen' });
      }
      if (request.amountMinor < deps.policy.minimumMinor) {
        return err({
          kind: 'payout_below_minimum',
          minimumMinor: deps.policy.minimumMinor,
        });
      }
      if ((await payouts.open(request.userId)) !== undefined) return err({ kind: 'payout_open' });
      const destination = await payouts.destination(
        request.userId,
        request.channel,
        request.destination,
        now,
      );
      const usableAt = destination.createdAt + deps.policy.destinationDelayMs;
      if (usableAt > now) return err({ kind: 'destination_not_ready', usableAt });
      const id = await payouts.newId();
      const wallet = { kind: 'user_wallet', userId: request.userId } as const;
      const posted = await ledger.postEntry({
        idempotencyKey: `payout_request:${id}`,
        kind: 'payout_request',
        ref: { type: 'payout', id },
        currency: 'EGP',
        actorUserId: request.userId,
        postings: [
          { account: wallet, minor: -request.amountMinor },
          {
            account: { kind: 'payout_in_flight', userId: request.userId },
            minor: request.amountMinor,
          },
        ],
      });
      if (!posted.ok) {
        const available = await ledger.balanceOf(wallet, 'EGP');
        return err({
          kind: 'insufficient_funds',
          requiredMinor: request.amountMinor,
          availableMinor: available.minor,
        });
      }
      return ok(
        await payouts.insert({
          id,
          userId: request.userId,
          amountMinor: request.amountMinor,
          channel: request.channel,
          destinationId: destination.id,
          firstWithdrawal: !(await payouts.hasAny(request.userId)),
          at: now,
        }),
      );
    }),

  decide: (id: string, decision: Decision, actorUserId: string) =>
    deps.unitOfWork.run(
      async ({ payouts, ledger, notifier }): Promise<Result<Payout, PayoutError>> => {
        const payout = await payouts.lock(id);
        if (payout === undefined) return err({ kind: 'payout_not_found' });
        if (payout.state !== 'requested')
          return err({ kind: 'payout_not_open', state: payout.state });
        const inFlight = {
          kind: 'payout_in_flight',
          userId: payout.userId,
        } as const;
        const counter =
          decision.state === 'settled'
            ? ({ kind: 'provider_clearing', provider: 'manual' } as const)
            : ({ kind: 'user_wallet', userId: payout.userId } as const);
        const posted = await ledger.postEntry({
          idempotencyKey: `${keyOf(decision)}:${id}`,
          kind: keyOf(decision),
          ref: { type: 'payout', id },
          currency: 'EGP',
          actorUserId,
          postings: [
            { account: inFlight, minor: -payout.amountMinor },
            { account: counter, minor: payout.amountMinor },
          ],
        });
        if (!posted.ok) throw new Error(`payout ${id} has no money in flight`);
        await notifier.notify({
          userId: payout.userId,
          kind: decision.state === 'settled' ? 'payout_settled' : 'payout_failed',
          key: `${keyOf(decision)}:${id}`,
          amountMinor: payout.amountMinor,
          subjectId: id,
          ...(decision.state === 'failed' && { reason: decision.reason }),
        });
        return ok(await payouts.decide(payout, decision, actorUserId, deps.clock.now()));
      },
    ),

  list: (filter: PayoutListFilter) => deps.unitOfWork.run(({ payouts }) => payouts.list(filter)),

  find: (id: string) => deps.unitOfWork.run(({ payouts }) => payouts.find(id)),
});
