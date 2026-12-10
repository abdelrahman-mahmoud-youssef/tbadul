import type { Platform } from '@engagement-exchange/contracts';
import { createDatabase, type DatabaseClient } from '@engagement-exchange/db';
import {
  createSocialAccounts,
  createTelegramLinking,
  createVerificationAccounts,
  drizzleVerificationAccountPool,
  drizzleClaimRepository,
  drizzleTelegramLinks,
  randomCodes,
  uuidIds,
  type SocialAccounts,
  type TelegramLinking,
  type VerificationAccounts,
} from '@engagement-exchange/social-accounts';
import {
  allSinks,
  assembleSources,
  createHttpClient,
  createVerifier,
  defaultSourceOrders,
  drizzleCheckLog,
  drizzleProfileCache,
  drizzleSpendLedger,
  err,
  fallbackCounter,
  ok,
  planSourceOrders,
  type AssembledSources,
  type Clock,
  type DailyBudget,
  type FallbackCounter,
  type KnownSourceName,
  type MeasurementSink,
  type Result,
  type SourceOrders,
  type SpendLedger,
} from '@engagement-exchange/verification';
import { createAuth, type Auth } from '../auth/auth.ts';
import { ApiError } from '../http/errors.ts';
import type { Exchange } from '@engagement-exchange/exchange';
import { composeExchange } from './compose-exchange.ts';
import type { Env } from './config.ts';

export type SourceBudgets = readonly (readonly [KnownSourceName, DailyBudget])[];

export type Warn = (fields: Record<string, unknown>, message: string) => void;

interface SourcePlan {
  readonly configured: readonly KnownSourceName[];
  readonly leftOut: readonly KnownSourceName[];
  readonly orders: SourceOrders;
}

export interface Api {
  readonly database: DatabaseClient;
  readonly auth: Auth;
  readonly socialAccounts: SocialAccounts;
  readonly verificationAccounts: VerificationAccounts;
  readonly telegram: TelegramParts | undefined;
  readonly fallbacks: FallbackCounter;
  readonly sources: SourcePlan;
  readonly exchange: Exchange | undefined;
  readonly features: Features;
  readonly budgets: SourceBudgets;
  readonly spend: SpendLedger;
}

export interface Features {
  readonly withdrawals: boolean;
  readonly notifications: boolean;
  readonly feedFilters: boolean;
  readonly campaignAnalytics: boolean;
  readonly settings: boolean;
  readonly landing: boolean;
  readonly instagram: boolean;
  readonly telegram: boolean;
  readonly youtube: boolean;
  readonly walletTransfer: boolean;
  readonly accountHide: boolean;
  readonly announcementBanner: boolean;
}

export interface TelegramParts {
  readonly linking: TelegramLinking;
  readonly botUsername: string;
}

export interface ApiParts {
  readonly sources?: AssembledSources;
  readonly clock?: Clock;
}

const pageCap = 3;

export const confirmDelaysOf = (env: Env) => ({
  confirmDelayMs: env.VERIFICATION_CONFIRM_DELAY_SECONDS * 1000,
  confirmDelayByPlatform: { telegram: env.TELEGRAM_CONFIRM_DELAY_SECONDS * 1000 },
});

const withSource = (orders: SourceOrders, name: KnownSourceName, on: boolean): SourceOrders => {
  if (!on) return orders;
  const add = (names: readonly KnownSourceName[]) =>
    names.includes(name) ? names : [...names, name];
  return { ...orders, profile: add(orders.profile), follows: add(orders.follows) };
};

const withPlatformSources = (env: Env, orders: SourceOrders): SourceOrders =>
  withSource(
    withSource(
      withSource(orders, 'hiker', env.INSTAGRAM_ENABLED && env.HIKERAPI_ACCESS_KEY !== undefined),
      'telegram',
      env.TELEGRAM_ENABLED && env.TELEGRAM_BOT_TOKEN !== undefined,
    ),
    'youtube',
    env.YOUTUBE_ENABLED && env.YOUTUBE_API_KEY !== undefined,
  );

const configuredOrders = (env: Env): SourceOrders => ({
  profile:
    env.VERIFICATION_SOURCE_ORDER_PROFILE ??
    env.VERIFICATION_SOURCE_ORDER ??
    defaultSourceOrders.profile,
  follows:
    env.VERIFICATION_SOURCE_ORDER_FOLLOWS ??
    env.VERIFICATION_SOURCE_ORDER ??
    defaultSourceOrders.follows,
  liked:
    env.VERIFICATION_SOURCE_ORDER_LIKED ??
    env.VERIFICATION_SOURCE_ORDER ??
    defaultSourceOrders.liked,
});

const dailyBudgets = (env: Env, sources: AssembledSources): SourceBudgets => {
  const configured: [KnownSourceName, DailyBudget | undefined][] = [
    [
      'ensemble',
      env.ENSEMBLEDATA_DAILY_UNITS === undefined
        ? undefined
        : { unit: 'units', daily: env.ENSEMBLEDATA_DAILY_UNITS },
    ],
    [
      'scraptik',
      env.SCRAPTIK_DAILY_REQUESTS === undefined
        ? undefined
        : { unit: 'request', daily: env.SCRAPTIK_DAILY_REQUESTS },
    ],
    [
      'tokapi',
      env.TOKAPI_DAILY_REQUESTS === undefined
        ? undefined
        : { unit: 'request', daily: env.TOKAPI_DAILY_REQUESTS },
    ],
    [
      'hiker',
      env.HIKERAPI_DAILY_REQUESTS === undefined
        ? undefined
        : { unit: 'request', daily: env.HIKERAPI_DAILY_REQUESTS },
    ],
    [
      'youtube',
      env.YOUTUBE_ENABLED ? { unit: 'units', daily: env.YOUTUBE_DAILY_UNITS } : undefined,
    ],
    [
      'lamatok',
      env.LAMATOK_DAILY_REQUESTS === undefined
        ? undefined
        : { unit: 'request', daily: env.LAMATOK_DAILY_REQUESTS },
    ],
  ];
  return configured
    .filter(
      (entry): entry is [KnownSourceName, DailyBudget] =>
        entry[1] !== undefined && sources.has(entry[0]),
    )
    .map(([name, budget]) => [name, { ...budget, interactiveShare: 1 - env.RECHECK_BUDGET_SHARE }]);
};

const assembled = (env: Env): AssembledSources =>
  assembleSources(
    {
      signerUrl: env.TIKTOK_SIGNER_URL,
      lamatokKey: env.LAMATOK_ACCESS_KEY,
      ensembleTokens: [
        ...env.ENSEMBLEDATA_TOKENS,
        ...(env.ENSEMBLEDATA_TOKEN === undefined ? [] : [env.ENSEMBLEDATA_TOKEN]),
      ],
      rapidApiKey: env.RAPIDAPI_KEY ?? env.SCRAPTIK_RAPIDAPI_KEY,
      hikerKey: env.INSTAGRAM_ENABLED ? env.HIKERAPI_ACCESS_KEY : undefined,
      telegramToken: env.TELEGRAM_ENABLED ? env.TELEGRAM_BOT_TOKEN : undefined,
      youtubeKey: env.YOUTUBE_ENABLED ? env.YOUTUBE_API_KEY : undefined,
    },
    createHttpClient({ headers: () => ({}) }),
  );

const checkLogSink = (database: DatabaseClient, env: Env, warn: Warn): MeasurementSink => {
  const checkLog = drizzleCheckLog(database.db, env.MEASUREMENT_HMAC_KEY);
  return {
    record: (attempt) => {
      checkLog.append(attempt, {}).catch((error: unknown) => {
        warn({ err: error, source: attempt.source }, 'check log: attempt not stored');
      });
    },
  };
};

const featuresOf = (env: Env, exchange: boolean): Features => ({
  withdrawals: exchange && env.WITHDRAWALS_ENABLED,
  notifications: exchange && env.NOTIFICATIONS_ENABLED,
  feedFilters: exchange && env.FEED_FILTERS_ENABLED,
  campaignAnalytics: exchange && env.CAMPAIGN_ANALYTICS_ENABLED,
  settings: env.SETTINGS_ENABLED,
  landing: env.LANDING_SECTIONS_ENABLED,
  instagram: env.INSTAGRAM_ENABLED && env.HIKERAPI_ACCESS_KEY !== undefined,
  telegram:
    env.TELEGRAM_ENABLED &&
    env.TELEGRAM_BOT_TOKEN !== undefined &&
    env.TELEGRAM_BOT_USERNAME !== undefined,
  youtube: env.YOUTUBE_ENABLED && env.YOUTUBE_API_KEY !== undefined,
  walletTransfer: exchange && env.WALLET_TRANSFER_ENABLED,
  accountHide: exchange && env.ACCOUNT_HIDE_ENABLED,
  announcementBanner: exchange && env.ANNOUNCEMENT_BANNER_ENABLED,
});

export const composeApi = (env: Env, warn: Warn, parts: ApiParts = {}): Result<Api, string> => {
  const sources = parts.sources ?? assembled(env);
  const planned = planSourceOrders(
    withPlatformSources(env, configuredOrders(env)),
    new Set(sources.keys()),
  );
  if (!planned.ok) return err(`no configured source left for ${planned.error.check} checks`);
  const { orders, leftOut } = planned.value;
  const database = createDatabase(env.DATABASE_URL);
  const fallbacks = fallbackCounter();
  const clock = parts.clock;
  const budgets = dailyBudgets(env, sources);
  const spend = drizzleSpendLedger(database.db);
  const verifier = createVerifier(
    {
      order: {
        profile: [...orders.profile],
        follows: [...orders.follows],
        liked: [...orders.liked],
      },
      timeoutMs: env.OUTBOUND_TIMEOUT_MS,
      pageCap,
      confirmNotFollowing: env.VERIFICATION_CONFIRM_NOT_FOLLOWING,
      confirmNotFound: env.VERIFICATION_CONFIRM_NOT_FOUND,
      confirmSameSource: ['instagram', 'telegram', 'youtube'],
      ...confirmDelaysOf(env),
      budgets: Object.fromEntries(budgets),
      concurrency: Object.fromEntries(
        [...sources.keys()].map((name) => [
          name,
          { limit: env.VERIFICATION_CONCURRENCY, queue: env.VERIFICATION_QUEUE },
        ]),
      ),
    },
    {
      sources: [...sources.values()],
      measurements: allSinks(checkLogSink(database, env, warn), fallbacks),
      profileCache: drizzleProfileCache(database.db),
      spendLedger: spend,
      onBudgetReached: (source, day) => {
        warn({ source, day }, 'source reached its daily budget: skipped until the next UTC day');
      },
      ...(clock !== undefined && { clock }),
    },
  );
  const pool = drizzleVerificationAccountPool(database.db);
  const claims = drizzleClaimRepository(database.db);
  const exchange = composeExchange(env, {
    db: database.db,
    verifier,
    clock: clock ?? { now: () => Date.now() },
  });
  const features = featuresOf(env, exchange !== undefined);
  return ok({
    database,
    auth: createAuth(database.db, {
      secret: env.BETTER_AUTH_SECRET,
      publicOrigin: env.PUBLIC_WEB_ORIGIN,
      credentialAttemptsPerMinute: env.AUTH_ATTEMPTS_PER_MINUTE,
    }),
    socialAccounts: createSocialAccounts(
      { eligibility: {}, cooldown: {} },
      {
        verifier,
        repository: claims,
        pool,
        ids: uuidIds,
        ...(exchange !== undefined && { openWork: exchange.openWork }),
        ...(clock !== undefined && { clock }),
      },
    ),
    verificationAccounts: createVerificationAccounts({
      verifier,
      accounts: pool,
      ...(clock !== undefined && { clock }),
    }),
    telegram:
      features.telegram && env.TELEGRAM_BOT_USERNAME !== undefined
        ? {
            botUsername: env.TELEGRAM_BOT_USERNAME,
            linking: createTelegramLinking(
              { eligibility: {}, cooldown: {} },
              {
                links: drizzleTelegramLinks(database.db),
                repository: claims,
                codes: randomCodes,
                ids: uuidIds,
                ...(clock !== undefined && { clock }),
              },
            ),
          }
        : undefined,
    fallbacks,
    sources: { configured: [...sources.keys()], leftOut, orders },
    exchange,
    features,
    budgets,
    spend,
  });
};

export const platformLive = (features: Features, platform: Platform): boolean =>
  platform === 'tiktok' || features[platform];

export const requirePlatform = (features: Features, platform: Platform): void => {
  if (!platformLive(features, platform)) {
    throw new ApiError({ code: 'platform_unavailable' });
  }
};
