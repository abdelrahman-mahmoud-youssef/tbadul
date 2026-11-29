import { PgBoss } from 'pg-boss';
import type { JobQueue } from '../../ports/queue.ts';

export interface PgBossQueueOptions {
  readonly localConcurrency: number;
}

const pgBossQueue = (boss: PgBoss, options: PgBossQueueOptions): JobQueue => ({
  enqueue: async (name, payload, { singletonKey, delayMs } = {}) =>
    (await boss.send(name, payload as object, {
      ...(singletonKey !== undefined && { singletonKey }),
      ...(delayMs !== undefined && { startAfter: Math.ceil(delayMs / 1000) }),
    })) ?? undefined,

  work: async (name, handler) => {
    await boss.createQueue(name, { policy: 'stately' });
    await boss.work(name, { localConcurrency: options.localConcurrency }, async (jobs) => {
      for (const job of jobs) await handler({ id: job.id, payload: job.data });
    });
  },

  schedule: async (name, cron) => {
    await boss.createQueue(name, { policy: 'stately' });
    await boss.schedule(name, cron);
  },
});

export interface StartedQueue {
  readonly queue: JobQueue;
  readonly stop: () => Promise<void>;
}

export const startPgBossQueue = async (
  connectionString: string,
  options: PgBossQueueOptions & { readonly onError: (error: Error) => void },
): Promise<StartedQueue> => {
  const boss = new PgBoss(connectionString);
  boss.on('error', options.onError);
  await boss.start();
  return {
    queue: pgBossQueue(boss, options),
    stop: () => boss.stop({ graceful: true, timeout: 10_000 }),
  };
};
