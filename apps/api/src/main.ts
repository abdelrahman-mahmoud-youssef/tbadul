import { migrationsApplied } from '@engagement-exchange/db';
import { createApp } from './app.ts';
import { configErrors, readEnv } from './core/config.ts';
import { startJobs } from './jobs/start-jobs.ts';

const env = readEnv(process.env);
if (!env.success) {
  for (const line of configErrors(env.error)) console.error(line);
  process.exit(64);
}

const created = await createApp(env.data);
if (!created.ok) {
  console.error(created.error);
  process.exit(64);
}

const { app, api } = created.value;
const refusal = await migrationsApplied(api.database.db).then(
  (applied) =>
    applied
      ? undefined
      : 'the database schema is missing or behind: run pnpm --filter @engagement-exchange/db migrate',
  () => 'the database at DATABASE_URL is unreachable',
);
if (refusal !== undefined) {
  app.getHttpAdapter().getInstance().log.error(refusal);
  await app.close();
  process.exit(64);
}

if (api.exchange !== undefined) {
  const split = await api.exchange.wallet.split();
  app
    .getHttpAdapter()
    .getInstance()
    .log.info(
      { holders: split.holders, moved: split.moved, refused: split.refused },
      'wallet split finished',
    );
}

if (api.exchange !== undefined || api.telegram !== undefined) {
  const fastify = app.getHttpAdapter().getInstance();
  const jobLog = {
    info: (fields: Record<string, unknown>, message: string) => {
      fastify.log.info(fields, message);
    },
    warn: (fields: Record<string, unknown>, message: string) => {
      fastify.log.warn(fields, message);
    },
    error: (fields: Record<string, unknown>, message: string) => {
      fastify.log.error(fields, message);
    },
  };
  await startJobs(
    env.data,
    { exchange: api.exchange, telegram: api.telegram?.linking },
    jobLog,
  ).then(
    (stopJobs) => {
      for (const signal of ['SIGTERM', 'SIGINT'] as const) {
        process.once(signal, () => {
          void stopJobs();
        });
      }
    },
    (error: unknown) => {
      jobLog.error({ err: error }, 'job runner did not start: re-checks wait until it does');
    },
  );
}

app.enableShutdownHooks();
await app.listen({ port: env.data.API_PORT, host: env.data.API_HOST });
