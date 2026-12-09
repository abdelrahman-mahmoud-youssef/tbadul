import { cooldownAfter } from '@engagement-exchange/social-accounts';
import { err, ok, type Result } from '@engagement-exchange/verification';
import { planHold } from '../../domain/holds/hold.ts';
import { submittable, type Reservation } from '../../domain/tasks/reservation.ts';
import { pendingEarningsOf } from '../../domain/wallet/wallets.ts';
import type { ReservationView } from '../../ports/tasks/task-repository.ts';
import type { TaskDeps, TaskError } from './deps.ts';
import { askVerifier } from './reserve-task.ts';
import { checkRecordOf, taskCheckOf } from './task-check.ts';

export interface SubmitResult {
  readonly outcome: 'verified' | 'not_following' | 'private' | 'not_found' | 'source_error';
  readonly reservation: Reservation;
  readonly nextAllowedAt: number;
}

export const ownedReservation = async (
  deps: TaskDeps,
  id: string,
  userId: string,
): Promise<Result<ReservationView, TaskError>> => {
  const view = await deps.reader.reservation(id);
  return view?.userId === userId ? ok(view) : err({ kind: 'reservation_not_found' });
};

const refusalOf = (view: ReservationView, now: number): TaskError | undefined => {
  if (view.state !== 'reserved') {
    return { kind: 'reservation_not_submittable', state: view.state };
  }
  if (view.expiresAt <= now) return { kind: 'reservation_expired' };
  if (view.nextSubmitAt !== null && view.nextSubmitAt > now) {
    return { kind: 'cooldown_active', retryAt: view.nextSubmitAt, waitMs: view.nextSubmitAt - now };
  }
  return undefined;
};

export const submitTaskWith =
  (deps: TaskDeps) =>
  async (id: string, userId: string): Promise<Result<SubmitResult, TaskError>> => {
    const owned = await ownedReservation(deps, id, userId);
    if (!owned.ok) return owned;
    const view = owned.value;
    const refusal = refusalOf(view, deps.clock.now());
    if (refusal !== undefined) return err(refusal);
    const performer = await deps.reader.performer(userId, {
      linkedAccountId: view.linkedAccountId,
    });
    const check = performer === undefined ? undefined : taskCheckOf(view.target, performer);
    if (check === undefined) return err({ kind: 'reservation_not_submittable', state: view.state });

    const verdict = await askVerifier(deps, check);
    const now = deps.clock.now();
    if (verdict.outcome === 'source_error') {
      return ok({ outcome: 'source_error', reservation: view, nextAllowedAt: now });
    }

    return deps.unitOfWork.run(async ({ tasks, holds, ledger }) => {
      const locked = await tasks.lock(id);
      if (locked === undefined || !submittable(locked, now)) {
        return err(
          locked?.state === 'reserved'
            ? { kind: 'reservation_expired' }
            : { kind: 'reservation_not_submittable', state: locked?.state ?? view.state },
        );
      }
      await tasks.recordCheck(checkRecordOf(id, 'submit', verdict, now));
      if (verdict.outcome !== 'verified') {
        const nextAllowedAt = now + cooldownAfter(locked.failedSubmits + 1, deps.policy.cooldown);
        const deferred = await tasks.defer(locked, nextAllowedAt);
        return ok({ outcome: verdict.outcome, reservation: deferred, nextAllowedAt });
      }
      const held = await tasks.markHeld(locked);
      const { target } = view;
      await holds.insert(
        planHold(
          {
            reservationId: id,
            userId,
            campaignId: target.campaignId,
            targetId: target.id,
            kind: target.kind,
            performerPlatformAccountId: locked.performerPlatformAccountId,
            rewardMinor: target.rewardMinor,
            feeMinor: target.feeMinor,
            startsAt: now,
          },
          deps.policy.plan,
          deps.random,
        ),
      );
      if (target.rewardMinor > 0n) {
        const posted = await ledger.postEntry({
          idempotencyKey: `complete:${id}`,
          kind: 'complete',
          ref: { type: 'reservation', id },
          currency: target.currency,
          postings: [
            {
              account: { kind: 'campaign_escrow', campaignId: target.campaignId },
              minor: -target.rewardMinor,
            },
            { account: pendingEarningsOf(userId), minor: target.rewardMinor },
          ],
        });
        if (!posted.ok)
          throw new Error(`completion of ${id} could not be posted: ${posted.error.kind}`);
      }
      return ok({ outcome: 'verified', reservation: held, nextAllowedAt: now });
    });
  };
