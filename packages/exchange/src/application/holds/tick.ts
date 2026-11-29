import type { Random } from '../../domain/holds/plan.ts';
import type { JobQueue } from '../../ports/queue.ts';

export const tickJob = 'exchange-tick';

export const recheckJob = 'recheck-performer';

export interface RecheckJob {
  readonly performerPlatformAccountId: string;
}

export interface TickDeps {
  readonly sweepReservations: (limit: number) => Promise<number>;
  readonly endCampaigns: (limit: number) => Promise<number>;
  readonly duePerformers: (limit: number) => Promise<readonly string[]>;
  readonly random: Random;
  readonly spreadMs: number;
  readonly limit: number;
}

export interface TickSummary {
  readonly expired: number;
  readonly ended: number;
  readonly queued: number;
}

export const tickWith =
  (deps: TickDeps) =>
  async (queue: Pick<JobQueue, 'enqueue'>): Promise<TickSummary> => {
    const expired = await deps.sweepReservations(deps.limit);
    const ended = await deps.endCampaigns(deps.limit);
    const performers = await deps.duePerformers(deps.limit);
    for (const performerPlatformAccountId of performers) {
      const job: RecheckJob = { performerPlatformAccountId };
      await queue.enqueue(recheckJob, job, {
        singletonKey: performerPlatformAccountId,
        delayMs: Math.floor(deps.random() * deps.spreadMs),
      });
    }
    return { expired, ended, queued: performers.length };
  };
