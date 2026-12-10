import { holds, invariantRuns, taskChecks } from '@engagement-exchange/db';
import type { Executor } from '@engagement-exchange/ledger';
import { and, count, desc, eq, gte, inArray, lte, or, sql } from 'drizzle-orm';

export interface InvariantCheckView {
  readonly id: string;
  readonly violations: number;
}

export interface InvariantRunView {
  readonly at: number;
  readonly ok: boolean;
  readonly checks: readonly InvariantCheckView[];
}

export interface OpsSummary {
  readonly dueRechecks: number;
  readonly checkOutcomes: Readonly<Record<string, number>>;
  readonly invariantRun: InvariantRunView | undefined;
}

export const drizzleOpsReader = (db: Executor) => ({
  summary: async (now: number, since: number): Promise<OpsSummary> => {
    const at = new Date(now);
    const [due, outcomes, latest] = await Promise.all([
      db
        .select({ total: count() })
        .from(holds)
        .where(
          or(
            and(eq(holds.state, 'holding'), lte(holds.nextCheckAt, at)),
            and(eq(holds.state, 'released'), lte(holds.spotCheckAt, at)),
          ),
        ),
      db
        .select({ purpose: taskChecks.purpose, outcome: taskChecks.outcome, total: count() })
        .from(taskChecks)
        .where(
          and(
            inArray(taskChecks.purpose, ['recheck', 'gate', 'spot']),
            gte(taskChecks.checkedAt, new Date(since)),
          ),
        )
        .groupBy(taskChecks.purpose, taskChecks.outcome),
      db
        .select({
          at: invariantRuns.at,
          ok: sql<boolean>`coalesce((${invariantRuns.results} ->> 'ok')::boolean, false)`,
          checks: sql<InvariantCheckView[] | null>`${invariantRuns.results} -> 'checks'`,
        })
        .from(invariantRuns)
        .orderBy(desc(invariantRuns.at))
        .limit(1),
    ]);
    const [run] = latest;
    return {
      dueRechecks: due[0]?.total ?? 0,
      checkOutcomes: Object.fromEntries(
        outcomes.map((row) => [`${row.purpose}.${row.outcome}`, row.total]),
      ),
      invariantRun:
        run === undefined
          ? undefined
          : {
              at: run.at.getTime(),
              ok: run.ok,
              checks: (run.checks ?? []).map(({ id, violations }) => ({ id, violations })),
            },
    };
  },
});
