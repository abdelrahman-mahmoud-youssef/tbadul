import { err, ok, type Result } from '@engagement-exchange/verification';
import type { Reservation } from '../../domain/tasks/reservation.ts';
import type {
  FeedFilter,
  ReservationListFilter,
  ReservationView,
} from '../../ports/tasks/task-repository.ts';
import type { TaskDeps, TaskError } from './deps.ts';
import { ownedReservation } from './submit-task.ts';

export const cancelReservationWith =
  (deps: TaskDeps) =>
  async (id: string, userId: string): Promise<Result<Reservation, TaskError>> => {
    const owned = await ownedReservation(deps, id, userId);
    if (!owned.ok) return owned;
    return deps.unitOfWork.run(async ({ tasks }) => {
      const locked = await tasks.lock(id);
      if (locked?.state !== 'reserved') {
        return err({ kind: 'reservation_not_submittable', state: locked?.state ?? 'cancelled' });
      }
      return ok(await tasks.release(locked, 'cancelled'));
    });
  };

export const sweepReservationsWith =
  (deps: TaskDeps) =>
  (limit: number): Promise<number> =>
    deps.unitOfWork.run(({ tasks }) => tasks.sweepExpired(deps.clock.now(), limit));

export const readTasksWith = (deps: TaskDeps) => ({
  feed: (filter: Omit<FeedFilter, 'now'>) => deps.reader.feed({ ...filter, now: deps.clock.now() }),
  reservations: (filter: ReservationListFilter): Promise<readonly ReservationView[]> =>
    deps.reader.reservations(filter),
  reservation: (id: string, userId: string): Promise<Result<ReservationView, TaskError>> =>
    ownedReservation(deps, id, userId),
});
