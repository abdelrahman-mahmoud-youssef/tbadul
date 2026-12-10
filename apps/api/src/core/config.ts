import { knownSourceNames } from '@engagement-exchange/verification';
import { z } from 'zod';

const list = (value: string): string[] =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '');

const order = z
  .string()
  .transform(list)
  .pipe(z.array(z.enum(knownSourceNames)).min(1))
  .optional();

const positiveInt = z.coerce.number().int().positive();

const share = z.coerce.number().gt(0).max(1);

const rate = z.coerce.number().min(0).max(1);

const minorAmount = z.coerce.bigint().positive();

const flag = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');

export const envSchema = z.object({
  API_PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
  API_HOST: z.string().min(1).default('127.0.0.1'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  BETTER_AUTH_SECRET: z.string().min(32),
  PUBLIC_WEB_ORIGIN: z.url({ protocol: /^https?$/ }).transform((url) => new URL(url).origin),
  CORS_ORIGINS: z
    .string()
    .default('')
    .transform(list)
    .pipe(z.array(z.url().transform((url) => new URL(url).origin))),
  TIKTOK_SIGNER_URL: z.url().default('http://localhost:8080'),
  LAMATOK_ACCESS_KEY: z.string().optional(),
  HIKERAPI_ACCESS_KEY: z.string().optional(),
  ENSEMBLEDATA_TOKEN: z.string().optional(),
  ENSEMBLEDATA_TOKENS: z.string().default('').transform(list),
  RAPIDAPI_KEY: z.string().optional(),
  SCRAPTIK_RAPIDAPI_KEY: z.string().optional(),
  VERIFICATION_SOURCE_ORDER: order,
  VERIFICATION_SOURCE_ORDER_PROFILE: order,
  VERIFICATION_SOURCE_ORDER_FOLLOWS: order,
  VERIFICATION_SOURCE_ORDER_LIKED: order,
  VERIFICATION_CONFIRM_NOT_FOLLOWING: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  VERIFICATION_CONFIRM_NOT_FOUND: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  VERIFICATION_CONCURRENCY: positiveInt.default(4),
  VERIFICATION_QUEUE: z.coerce.number().int().nonnegative().default(32),
  ENSEMBLEDATA_DAILY_UNITS: z.coerce.number().positive().optional(),
  SCRAPTIK_DAILY_REQUESTS: z.coerce.number().positive().optional(),
  TOKAPI_DAILY_REQUESTS: z.coerce.number().positive().optional(),
  LAMATOK_DAILY_REQUESTS: z.coerce.number().positive().optional(),
  HIKERAPI_DAILY_REQUESTS: z.coerce.number().positive().optional(),
  OUTBOUND_TIMEOUT_MS: positiveInt.default(15_000),
  MEASUREMENT_HMAC_KEY: z.string().optional(),
  AUTH_ATTEMPTS_PER_MINUTE: positiveInt.default(10),
  RATE_LIMIT_MAX: positiveInt.default(10),
  RATE_LIMIT_WINDOW_MS: positiveInt.default(60_000),
  EXCHANGE_ENABLED: flag,
  WITHDRAWALS_ENABLED: flag,
  NOTIFICATIONS_ENABLED: flag,
  FEED_FILTERS_ENABLED: flag,
  CAMPAIGN_ANALYTICS_ENABLED: flag,
  SETTINGS_ENABLED: flag,
  LANDING_SECTIONS_ENABLED: flag,
  INSTAGRAM_ENABLED: flag,
  TELEGRAM_ENABLED: flag,
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_BOT_USERNAME: z.string().optional(),
  TELEGRAM_CONFIRM_DELAY_SECONDS: z.coerce.number().int().nonnegative().default(30),
  YOUTUBE_ENABLED: flag,
  WALLET_TRANSFER_ENABLED: flag,
  ACCOUNT_HIDE_ENABLED: flag,
  ANNOUNCEMENT_BANNER_ENABLED: flag,
  YOUTUBE_API_KEY: z.string().optional(),
  YOUTUBE_DAILY_UNITS: z.coerce.number().positive().default(4500),
  VERIFICATION_CONFIRM_DELAY_SECONDS: z.coerce.number().int().nonnegative().default(3),
  HOLD_PERIOD_HOURS: positiveInt.default(168),
  RESERVATION_TTL_MINUTES: positiveInt.default(15),
  MAX_OPEN_RESERVATIONS_PER_USER: positiveInt.default(5),
  DAILY_TASK_CAP_PER_ACCOUNT: positiveInt.default(50),
  REVERSAL_THROTTLE_RATE: rate.default(0.3),
  REVERSAL_THROTTLE_MIN_SAMPLE: positiveInt.default(10),
  RECHECKS_PER_HOLD: positiveInt.default(2),
  RECHECK_MIN_GAP_HOURS: positiveInt.default(12),
  RECHECK_BATCH_WINDOW_HOURS: positiveInt.default(6),
  RECHECK_SPREAD_MINUTES: positiveInt.default(240),
  RECHECK_BUDGET_SHARE: share.default(0.5),
  RECHECK_MAX_PAGES: positiveInt.default(10),
  MAX_HOLD_EXTENSION_DAYS: positiveInt.default(14),
  EXTENSION_STEP_HOURS: positiveInt.default(24),
  OUTAGE_RELEASE_POLICY: z.enum(['release', 'hold']).default('release'),
  REWARD_MIN_MINOR_FOLLOW: minorAmount.default(50n),
  REWARD_MIN_MINOR_LIKE: minorAmount.default(25n),
  REWARD_MIN_MINOR_COMMENT: minorAmount.default(100n),
  FEE_RATE_BPS: z.coerce.number().int().min(0).max(10_000).default(2000),
  FEE_MIN_MINOR: minorAmount.default(100n),
  STRIKE_FREEZE_THRESHOLD: positiveInt.default(3),
  STRIKE_WINDOW_DAYS: positiveInt.default(30),
  SPOT_CHECK_RATE: rate.default(0.05),
  SPOT_CHECK_WINDOW_DAYS: positiveInt.default(30),
  ADVERTISER_REJECT_SHARE: rate.default(0.2),
  QUEUE_LOCAL_CONCURRENCY: positiveInt.default(2),
  WITHDRAWAL_MIN_MINOR: minorAmount.default(10_000n),
  WITHDRAWAL_DESTINATION_DELAY_HOURS: positiveInt.default(24),
  WITHDRAWAL_FIRST_DELAY_HOURS: positiveInt.default(24),
  PAYMOB_SECRET_KEY: z.string().optional(),
  PAYMOB_PUBLIC_KEY: z.string().optional(),
  PAYMOB_HMAC_SECRET: z.string().optional(),
  PAYMOB_INTEGRATION_ID: z.string().optional(),
  PAYOUTS_CLIENT_ID: z.string().optional(),
  PAYOUTS_CLIENT_SECRET: z.string().optional(),
  PAYOUTS_USERNAME: z.string().optional(),
  PAYOUTS_PASSWORD: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

export const readEnv = (source: Readonly<Record<string, string | undefined>>) =>
  envSchema.safeParse(
    Object.fromEntries(Object.entries(source).filter(([, value]) => value !== '')),
  );

export const configErrors = (error: z.ZodError): string[] =>
  error.issues.map((issue) => `config ${issue.path.join('.')}: ${issue.message}`);
