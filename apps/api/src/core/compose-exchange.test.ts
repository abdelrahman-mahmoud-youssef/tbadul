import { describe, expect, it } from 'vitest';
import { composeExchange } from './compose-exchange.ts';
import { readEnv } from './config.ts';

const source = {
  DATABASE_URL: 'postgres://user:pass@localhost:5432/db',
  BETTER_AUTH_SECRET: 'a'.repeat(32),
  PUBLIC_WEB_ORIGIN: 'http://localhost:3000',
};

const env = (extra: Record<string, string> = {}) => {
  const parsed = readEnv({ ...source, ...extra });
  if (!parsed.success) throw new Error('invalid test environment');
  return parsed.data;
};

describe('composeExchange', () => {
  it('composes nothing while EXCHANGE_ENABLED is unset', () => {
    expect(composeExchange(env())).toBeUndefined();
  });

  it('composes nothing when EXCHANGE_ENABLED is false', () => {
    expect(composeExchange(env({ EXCHANGE_ENABLED: 'false' }))).toBeUndefined();
  });

  it('composes the exchange with the planned defaults when enabled', () => {
    expect(composeExchange(env({ EXCHANGE_ENABLED: 'true' }))?.config).toEqual({
      HOLD_PERIOD_HOURS: 168,
      RESERVATION_TTL_MINUTES: 15,
      MAX_OPEN_RESERVATIONS_PER_USER: 5,
      DAILY_TASK_CAP_PER_ACCOUNT: 50,
      QUEUE_LOCAL_CONCURRENCY: 2,
    });
  });

  it('refuses a flag that is neither true nor false', () => {
    expect(readEnv({ ...source, EXCHANGE_ENABLED: 'yes' }).success).toBe(false);
  });
});
