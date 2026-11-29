import {
  err,
  ok,
  type Result,
  type Verdict,
  type VerifyOptions,
} from '@engagement-exchange/verification';
import { refusalFor, startOfDay } from '../../domain/tasks/eligibility.ts';
import type { Reservation } from '../../domain/tasks/reservation.ts';
import type { TaskDeps, TaskError } from './deps.ts';
import { taskCheckOf, type TaskCheck } from './task-check.ts';

export interface ReserveInput {
  readonly userId: string;
  readonly targetId: string;
  readonly linkedAccountId: string;
}

export const askVerifier = (
  deps: TaskDeps,
  check: TaskCheck,
  options: VerifyOptions = {},
): Promise<Verdict<'follows' | 'liked'>> =>
  check.kind === 'follows'
    ? deps.verifier.verify(check, options)
    : deps.verifier.verify(check, options);

export const reserveTaskWith =
  (deps: TaskDeps) =>
  async (input: ReserveInput): Promise<Result<Reservation, TaskError>> => {
    const now = deps.clock.now();
    const [target, performer] = await Promise.all([
      deps.reader.target(input.targetId),
      deps.reader.performer(input.userId, input.linkedAccountId),
    ]);
    if (target === undefined) return err({ kind: 'task_unavailable' });
    if (performer === undefined) return err({ kind: 'not_eligible', reason: 'other_platform' });
    const [callerPlatformAccountIds, completedToday, reversals] = await Promise.all([
      deps.reader.platformAccountsOf(input.userId),
      deps.reader.completedSince(performer.platformAccountId, startOfDay(now)),
      deps.reader.reversalsSince(input.userId, now - deps.policy.reversalWindowMs),
    ]);
    const refusal = refusalFor(
      { target, performer, callerPlatformAccountIds, completedToday, reversals, now },
      deps.policy,
    );
    if (refusal !== undefined) return err(refusal);
    const check = taskCheckOf(target, performer);
    if (check === undefined) return err({ kind: 'task_unavailable' });

    const baseline = await askVerifier(deps, check);
    switch (baseline.outcome) {
      case 'source_error':
        return err({ kind: 'source_unavailable' });
      case 'private':
      case 'not_found':
        return err({ kind: 'not_eligible', reason: baseline.outcome });
      case 'verified':
        await deps.unitOfWork.run(({ tasks }) =>
          tasks.exclude(target.id, performer.platformAccountId, deps.clock.now()),
        );
        return err({ kind: 'already_following' });
      case 'not_following':
        break;
    }

    return deps.unitOfWork.run(async ({ tasks }) => {
      const at = deps.clock.now();
      await tasks.lockUser(input.userId);
      if ((await tasks.openCount(input.userId)) >= deps.policy.maxOpenReservations) {
        return err({ kind: 'reservation_limit_reached', limit: deps.policy.maxOpenReservations });
      }
      if (await tasks.hasLive(input.userId, target.id)) return err({ kind: 'already_reserved' });
      await tasks.expireOverdue(target.id, at);
      if ((await tasks.lockCampaign(target.campaignId)) !== 'active') {
        return err({ kind: 'task_unavailable' });
      }
      if (!(await tasks.takeSlot(target.id))) return err({ kind: 'target_full' });
      return ok(
        await tasks.insert({
          targetId: target.id,
          userId: input.userId,
          linkedAccountId: performer.linkedAccountId,
          performerPlatformAccountId: performer.platformAccountId,
          reservedAt: at,
          expiresAt: at + deps.policy.reservationTtlMs,
        }),
      );
    });
  };
