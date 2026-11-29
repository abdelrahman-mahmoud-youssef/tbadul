import type { CooldownSchedule } from '@engagement-exchange/social-accounts';
import type { Clock } from '@engagement-exchange/verification';
import type { PlanPolicy, Random } from '../../domain/holds/plan.ts';
import type { EligibilityPolicy, Refusal } from '../../domain/tasks/eligibility.ts';
import type { ReservationState } from '../../domain/tasks/reservation.ts';
import type { TaskReader, TaskScope } from '../../ports/tasks/task-repository.ts';
import type { UnitOfWork } from '../../ports/unit-of-work.ts';
import type { ExchangeVerifier } from '../../ports/verifier.ts';

export interface TaskPolicy extends EligibilityPolicy {
  readonly reservationTtlMs: number;
  readonly maxOpenReservations: number;
  readonly cooldown: CooldownSchedule;
  readonly plan: PlanPolicy;
  readonly reversalWindowMs: number;
}

export interface TaskDeps {
  readonly reader: TaskReader;
  readonly unitOfWork: UnitOfWork<TaskScope>;
  readonly verifier: ExchangeVerifier;
  readonly clock: Clock;
  readonly random: Random;
  readonly policy: TaskPolicy;
}

export type TaskError =
  | Refusal
  | { readonly kind: 'already_following' }
  | { readonly kind: 'already_reserved' }
  | { readonly kind: 'reservation_limit_reached'; readonly limit: number }
  | { readonly kind: 'source_unavailable' }
  | { readonly kind: 'reservation_not_found' }
  | { readonly kind: 'reservation_expired' }
  | { readonly kind: 'reservation_not_submittable'; readonly state: ReservationState }
  | { readonly kind: 'cooldown_active'; readonly retryAt: number; readonly waitMs: number };
