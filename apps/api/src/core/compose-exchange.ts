import type { Env } from './config.ts';

export interface ExchangeApi {
  readonly config: Pick<
    Env,
    | 'HOLD_PERIOD_HOURS'
    | 'RESERVATION_TTL_MINUTES'
    | 'MAX_OPEN_RESERVATIONS_PER_USER'
    | 'DAILY_TASK_CAP_PER_ACCOUNT'
    | 'QUEUE_LOCAL_CONCURRENCY'
  >;
}

export const composeExchange = (env: Env): ExchangeApi | undefined =>
  env.EXCHANGE_ENABLED
    ? {
        config: {
          HOLD_PERIOD_HOURS: env.HOLD_PERIOD_HOURS,
          RESERVATION_TTL_MINUTES: env.RESERVATION_TTL_MINUTES,
          MAX_OPEN_RESERVATIONS_PER_USER: env.MAX_OPEN_RESERVATIONS_PER_USER,
          DAILY_TASK_CAP_PER_ACCOUNT: env.DAILY_TASK_CAP_PER_ACCOUNT,
          QUEUE_LOCAL_CONCURRENCY: env.QUEUE_LOCAL_CONCURRENCY,
        },
      }
    : undefined;
