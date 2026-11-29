import type { Clock } from '@engagement-exchange/verification';
import type { InvariantRun, InvariantStore } from '../../ports/reconciliation/invariant-store.ts';

export interface ReconcileDeps {
  readonly invariants: InvariantStore;
  readonly clock: Clock;
}

export const reconcileWith = (deps: ReconcileDeps) => async (): Promise<InvariantRun> => {
  const checks = await deps.invariants.check();
  const run = { ok: checks.every((check) => check.violations === 0), checks };
  await deps.invariants.record(deps.clock.now(), run);
  return run;
};
