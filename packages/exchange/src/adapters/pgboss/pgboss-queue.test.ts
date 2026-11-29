import { providedDatabaseUrl } from '@engagement-exchange/db/testing';
import { describe, expect, it } from 'vitest';
import { startPgBossQueue } from './pgboss-queue.ts';

const databaseUrl = providedDatabaseUrl();

describe.skipIf(databaseUrl === null)('the pg-boss queue', () => {
  it('delivers a job once per singleton key and stops cleanly', async () => {
    const errors: Error[] = [];
    const { queue, stop } = await startPgBossQueue(databaseUrl ?? '', {
      localConcurrency: 1,
      onError: (error) => errors.push(error),
    });
    const seen: unknown[] = [];
    let delivered: () => void = () => undefined;
    const arrived = new Promise<void>((resolve) => {
      delivered = resolve;
    });
    await queue.work('spike', (job) => {
      seen.push(job.payload);
      delivered();
      return Promise.resolve();
    });

    const first = await queue.enqueue('spike', { n: 1 }, { singletonKey: 'one' });
    const again = await queue.enqueue('spike', { n: 2 }, { singletonKey: 'one' });
    await arrived;
    await stop();

    expect(first).toBeTypeOf('string');
    expect(again).toBeUndefined();
    expect(seen).toEqual([{ n: 1 }]);
    expect(errors).toEqual([]);
  }, 60_000);
});
