import { describe, expect, it } from 'vitest';
import { exchangeConfig } from './compose-exchange.ts';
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

describe('exchange settings', () => {
  it('keeps the exchange off unless EXCHANGE_ENABLED is true', () => {
    expect(env().EXCHANGE_ENABLED).toBe(false);
    expect(env({ EXCHANGE_ENABLED: 'false' }).EXCHANGE_ENABLED).toBe(false);
    expect(env({ EXCHANGE_ENABLED: 'true' }).EXCHANGE_ENABLED).toBe(true);
  });

  it('maps the planned defaults into the exchange policy', () => {
    expect(exchangeConfig(env())).toMatchObject({
      pricing: { feeRateBps: 2000n, feeMinMinor: 100n },
      tasks: {
        reservationTtlMs: 15 * 60_000,
        maxOpenReservations: 5,
        dailyTaskCap: 50,
        plan: { holdPeriodMs: 168 * 3_600_000, checkCount: 2, minGapMs: 12 * 3_600_000 },
      },
      recheck: {
        decision: {
          extensionStepMs: 24 * 3_600_000,
          maxExtensionMs: 14 * 86_400_000,
          outageRelease: 'release',
        },
        spot: { rate: 0.05, windowMs: 30 * 86_400_000 },
        batchWindowMs: 6 * 3_600_000,
        maxPages: 10,
        spreadMs: 240 * 60_000,
      },
    });
  });

  it('keeps the background share of a source budget above zero', () => {
    expect(readEnv({ ...source, RECHECK_BUDGET_SHARE: '0' }).success).toBe(false);
    expect(env({ RECHECK_BUDGET_SHARE: '1' }).RECHECK_BUDGET_SHARE).toBe(1);
  });

  it('refuses a flag that is neither true nor false', () => {
    expect(readEnv({ ...source, EXCHANGE_ENABLED: 'yes' }).success).toBe(false);
  });
});
