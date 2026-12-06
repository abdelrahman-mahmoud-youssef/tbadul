export {
  drizzleCheckLog,
  type CheckLog,
  type CheckSubjects,
} from './adapters/drizzle/drizzle-check-log.ts';
export { drizzleProfileCache } from './adapters/drizzle/drizzle-profile-cache.ts';
export { drizzleSpendLedger } from './adapters/drizzle/drizzle-spend-ledger.ts';
export type { EnsembledataDeps } from './adapters/ensembledata/ensembledata-client.ts';
export { ensembledataSource } from './adapters/ensembledata/ensembledata-source.ts';
export { createHttpClient, type HttpClient } from './adapters/http/http-client.ts';
export { fetchTransport, type Transport } from './adapters/http/transport.ts';
export type { LamatokDeps } from './adapters/lamatok/lamatok-client.ts';
export { hikerapiSource } from './adapters/hikerapi/hikerapi-source.ts';
export { lamatokSource } from './adapters/lamatok/lamatok-source.ts';
export {
  telegramClient,
  type BotRead,
  type TelegramClient,
} from './adapters/telegram/telegram-client.ts';
export { telegramSource } from './adapters/telegram/telegram-source.ts';
export { youtubeSource } from './adapters/youtube/youtube-source.ts';
export { scraperSource, type ScraperDeps } from './adapters/scraper/scraper-source.ts';
export { sidecarSigner } from './adapters/scraper/sidecar/sidecar-signer.ts';
export type { RapidApiDeps } from './adapters/rapidapi/rapidapi-client.ts';
export { scraptikSource } from './adapters/scraptik/scraptik-source.ts';
export { tokapiSource } from './adapters/tokapi/tokapi-source.ts';
export type { ProfileCacheTtl } from './application/cached-profile.ts';
export {
  allSinks,
  fallbackCounter,
  type FallbackCount,
  type FallbackCounter,
} from './application/fallback-counter.ts';
export type {
  Verify,
  VerifyFollowsBatch,
  VerifyLikedBatch,
  VerifyOptions,
  VerifyPerformer,
} from './application/chain.ts';
export type { VerifyOwnership } from './application/ownership.ts';
export {
  confirmationDelayMs,
  createVerifier,
  verifierConfigSchema,
  type Verifier,
  type VerifierConfig,
  type VerifierDeps,
} from './create-verifier.ts';
export { accountId, type AccountId, type ListedAccount } from './domain/account-id.ts';
export { failed, type Answer, type ListUnread, type SourceFailure } from './domain/answer.ts';
export type { Attempt } from './domain/attempt.ts';
export { bioContainsToken, parseBioToken, type BioToken } from './domain/bio-token.ts';
export {
  checkKinds,
  checkPlatform,
  type Check,
  type CheckKind,
  type CheckOf,
} from './domain/check.ts';
export { parseContentId, type ContentId } from './domain/content-id.ts';
export type { EvidenceByKind, ListEvidence, ProfileEvidence } from './domain/evidence.ts';
export type {
  FollowsAnswer,
  FollowsBatch,
  FollowsRead,
  FollowsTarget,
} from './domain/follows-batch.ts';
export type { LikedAnswer, LikedBatch, LikedRead } from './domain/liked-batch.ts';
export type { PerformerRecheck, PerformerVerdicts } from './domain/performer-recheck.ts';
export { parseHandle, type Handle } from './domain/handle.ts';
export { followsReadList } from './domain/platforms/rules.ts';
export type { InvalidInput, InvalidInputKind } from './domain/invalid-input.ts';
export {
  costUnits,
  outcomes,
  sourceErrorKinds,
  type Cost,
  type CostUnit,
  type Outcome,
  type SourceError,
  type SourceErrorKind,
} from './domain/outcome.ts';
export { platforms, samePlatform, type Platform } from './domain/platform.ts';
export { identityKey, sameIdentity, type PlatformScoped } from './domain/platform-scoped.ts';
export { err, ok, type Result } from './domain/result.ts';
export type { SourceName } from './domain/source-name.ts';
export type { Verdict } from './domain/verdict.ts';
export {
  assembleSources,
  defaultSourceOrders,
  knownSourceNames,
  planSourceOrders,
  type AssembledSources,
  type KnownSourceName,
  type NoSourceLeft,
  type PlannedSourceOrders,
  type SourceCredentials,
  type SourceOrders,
} from './source-assembly.ts';
export type { Clock } from './ports/clock.ts';
export type { MeasurementSink } from './ports/measurement-sink.ts';
export type { CachedProfile, ProfileCache, ProfileEntry } from './ports/profile-cache.ts';
export type { RequestSigner, SignedRequest } from './ports/request-signer.ts';
export type { SpendLedger } from './ports/spend-ledger.ts';
export type { BudgetReached, DailyBudget } from './adapters/resilience/with-budget.ts';
export type { ConcurrencyLimit } from './adapters/resilience/with-bulkhead.ts';
export type {
  CallContext,
  FollowsAsk,
  LikedAsk,
  Priority,
  SourceAnswer,
  SourceCheck,
  SourceCheckOf,
  VerificationSource,
} from './ports/verification-source.ts';
