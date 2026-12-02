import type { Database } from '@engagement-exchange/db';
import {
  createExchange,
  type Exchange,
  type ExchangeConfig,
  type ExchangeVerifier,
} from '@engagement-exchange/exchange';
import { socialAccountsConfigSchema } from '@engagement-exchange/social-accounts';
import type { Clock } from '@engagement-exchange/verification';
import type { Env } from './config.ts';

const hourMs = 3_600_000;
const dayMs = 24 * hourMs;

export const exchangeConfig = (env: Env): ExchangeConfig => ({
  pricing: {
    feeRateBps: BigInt(env.FEE_RATE_BPS),
    feeMinMinor: env.FEE_MIN_MINOR,
    rewardMinMinor: {
      follow: env.REWARD_MIN_MINOR_FOLLOW,
      like: env.REWARD_MIN_MINOR_LIKE,
      comment: env.REWARD_MIN_MINOR_COMMENT,
    },
  },
  tasks: {
    reservationTtlMs: env.RESERVATION_TTL_MINUTES * 60_000,
    maxOpenReservations: env.MAX_OPEN_RESERVATIONS_PER_USER,
    dailyTaskCap: env.DAILY_TASK_CAP_PER_ACCOUNT,
    throttleRate: env.REVERSAL_THROTTLE_RATE,
    throttleMinSample: env.REVERSAL_THROTTLE_MIN_SAMPLE,
    reversalWindowMs: 30 * dayMs,
    cooldown: socialAccountsConfigSchema.shape.cooldown.parse({}),
    plan: {
      holdPeriodMs: env.HOLD_PERIOD_HOURS * hourMs,
      checkCount: env.RECHECKS_PER_HOLD,
      minGapMs: env.RECHECK_MIN_GAP_HOURS * hourMs,
    },
  },
  trust: {
    freezeThreshold: env.STRIKE_FREEZE_THRESHOLD,
    strikeWindowMs: env.STRIKE_WINDOW_DAYS * dayMs,
  },
  recheck: {
    decision: {
      extensionStepMs: env.EXTENSION_STEP_HOURS * hourMs,
      maxExtensionMs: env.MAX_HOLD_EXTENSION_DAYS * dayMs,
      backoffMs: env.RECHECK_BATCH_WINDOW_HOURS * hourMs,
      outageRelease: env.OUTAGE_RELEASE_POLICY,
    },
    spot: {
      rate: env.SPOT_CHECK_RATE,
      windowMs: env.SPOT_CHECK_WINDOW_DAYS * dayMs,
      backoffMs: env.RECHECK_BATCH_WINDOW_HOURS * hourMs,
    },
    batchWindowMs: env.RECHECK_BATCH_WINDOW_HOURS * hourMs,
    maxPages: env.RECHECK_MAX_PAGES,
    spreadMs: env.RECHECK_SPREAD_MINUTES * 60_000,
    tickLimit: 100,
  },
  notifications: env.NOTIFICATIONS_ENABLED,
  payouts: {
    minimumMinor: env.WITHDRAWAL_MIN_MINOR,
    destinationDelayMs: env.WITHDRAWAL_DESTINATION_DELAY_HOURS * hourMs,
  },
});

export interface ExchangeParts {
  readonly db: Database;
  readonly verifier: ExchangeVerifier;
  readonly clock: Clock;
}

export const composeExchange = (env: Env, parts: ExchangeParts): Exchange | undefined =>
  env.EXCHANGE_ENABLED
    ? createExchange(exchangeConfig(env), { ...parts, random: Math.random })
    : undefined;
