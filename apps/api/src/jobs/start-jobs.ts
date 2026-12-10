import {
  recheckJob,
  startPgBossQueue,
  tickJob,
  type Exchange,
  type JobQueue,
} from '@engagement-exchange/exchange';
import type { TelegramLinking } from '@engagement-exchange/social-accounts';
import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';
import type { Env } from '../core/config.ts';
import { pollTimeoutSeconds, pollUpdates } from '../telegram/poll-updates.ts';
import { telegramBot } from '../telegram/telegram-bot.ts';

export interface JobLog {
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
  error(fields: Record<string, unknown>, message: string): void;
}

export interface JobParts {
  readonly exchange: Exchange | undefined;
  readonly telegram: TelegramLinking | undefined;
}

const recheckPayload = z.object({ performerPlatformAccountId: z.uuid() });

const everyMinute = '* * * * *';

const dailyAtThree = '0 3 * * *';

const reconcileJob = 'exchange-reconcile';

const telegramPollJob = 'telegram-poll';

const pollWindowMs = 50_000;

const pollBackoffMs = 5_000;

const startExchangeJobs = async (queue: JobQueue, exchange: Exchange, log: JobLog) => {
  await queue.work(recheckJob, async (job) => {
    const { performerPlatformAccountId } = recheckPayload.parse(job.payload);
    const summary = await exchange.holds.recheckPerformer(performerPlatformAccountId);
    log.info({ performerPlatformAccountId, ...summary }, 'performer re-checked');
  });
  await queue.work(tickJob, async () => {
    const split = await exchange.wallet.split();
    if (split.moved > 0 || split.refused.length > 0) {
      log.warn({ ...split }, 'legacy wallet money moved after the split');
    }
    const summary = await exchange.holds.tick(queue);
    log.info({ ...summary }, 'exchange tick');
  });
  await queue.work(reconcileJob, async () => {
    const run = await exchange.reconcile();
    const broken = run.checks.filter((check) => check.violations > 0);
    if (run.ok) log.info({ checks: run.checks.length }, 'invariants hold');
    else log.error({ broken }, 'invariants broken');
  });
  await queue.schedule(tickJob, everyMinute);
  await queue.schedule(reconcileJob, dailyAtThree);
  await queue.enqueue(reconcileJob, {});
};

const startTelegramPolling = async (
  env: Env,
  queue: JobQueue,
  linking: TelegramLinking,
  log: JobLog,
  stopping: () => boolean,
) => {
  const bot = telegramBot({
    token: env.TELEGRAM_BOT_TOKEN ?? '',
    timeoutMs: env.OUTBOUND_TIMEOUT_MS,
  });
  await queue.work(telegramPollJob, async () => {
    const until = Date.now() + pollWindowMs;
    while (Date.now() < until && !stopping()) {
      const read = await pollUpdates({ bot, linking, log, timeoutSeconds: pollTimeoutSeconds });
      if (!read) await sleep(pollBackoffMs);
    }
  });
  await queue.schedule(telegramPollJob, everyMinute);
  await queue.enqueue(telegramPollJob, {});
};

const reportingFailures = (queue: JobQueue, log: JobLog): JobQueue => ({
  ...queue,
  work: (name, handler) =>
    queue.work(name, async (job) => {
      try {
        await handler(job);
      } catch (error) {
        log.error({ err: error, job: name }, 'job failed');
        throw error;
      }
    }),
});

export const startJobs = async (
  env: Env,
  parts: JobParts,
  log: JobLog,
): Promise<() => Promise<void>> => {
  const started = await startPgBossQueue(env.DATABASE_URL, {
    localConcurrency: env.QUEUE_LOCAL_CONCURRENCY,
    onError: (error) => {
      log.error({ err: error }, 'job queue error');
    },
  });
  const queue = reportingFailures(started.queue, log);
  let stopped = false;
  if (parts.exchange !== undefined) await startExchangeJobs(queue, parts.exchange, log);
  if (parts.telegram !== undefined) {
    await startTelegramPolling(env, queue, parts.telegram, log, () => stopped);
  }
  return () => {
    stopped = true;
    return started.stop();
  };
};
