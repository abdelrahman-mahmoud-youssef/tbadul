import {
  recheckJob,
  startPgBossQueue,
  tickJob,
  type Exchange,
} from '@engagement-exchange/exchange';
import { z } from 'zod';
import type { Env } from '../core/config.ts';

export interface JobLog {
  info(fields: Record<string, unknown>, message: string): void;
  error(fields: Record<string, unknown>, message: string): void;
}

const recheckPayload = z.object({ performerPlatformAccountId: z.uuid() });

const everyMinute = '* * * * *';

export const startJobs = async (
  env: Env,
  exchange: Exchange,
  log: JobLog,
): Promise<() => Promise<void>> => {
  const { queue, stop } = await startPgBossQueue(env.DATABASE_URL, {
    localConcurrency: env.QUEUE_LOCAL_CONCURRENCY,
    onError: (error) => {
      log.error({ err: error }, 'job queue error');
    },
  });
  await queue.work(recheckJob, async (job) => {
    const { performerPlatformAccountId } = recheckPayload.parse(job.payload);
    const summary = await exchange.holds.recheckPerformer(performerPlatformAccountId);
    log.info({ performerPlatformAccountId, ...summary }, 'performer re-checked');
  });
  await queue.work(tickJob, async () => {
    const summary = await exchange.holds.tick(queue);
    log.info({ ...summary }, 'exchange tick');
  });
  await queue.schedule(tickJob, everyMinute);
  return stop;
};
