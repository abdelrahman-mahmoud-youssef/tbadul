import { z } from 'zod';
import { ruleReport } from './claims.ts';
import { claimState, isoTime, unavailableOutcome } from './vocabulary.ts';

const minorAmount = z.string().regex(/^\d+$/);

const bare = <Code extends string>(code: Code) => z.object({ code: z.literal(code) });

const detailed = <Code extends string, Details extends z.ZodRawShape>(
  code: Code,
  details: Details,
) => z.object({ code: z.literal(code), details: z.object(details) });

export const apiError = z.discriminatedUnion('code', [
  detailed('cooldown_active', { retryAt: isoTime, waitMs: z.number().int().nonnegative() }),
  detailed('eligibility_failed', { claimId: z.uuid(), results: z.array(ruleReport) }),
  detailed('limit_reached', { limit: z.number().int().positive() }),
  bare('account_owned_elsewhere'),
  bare('account_already_linked'),
  bare('linked_account_busy'),
  detailed('account_unavailable', { outcome: unavailableOutcome }),
  bare('pool_exhausted'),
  bare('claim_expired'),
  bare('claim_not_found'),
  detailed('claim_not_verifiable', { state: claimState }),
  detailed('claim_not_cancellable', { state: claimState }),
  detailed('invalid_handle', { reason: z.string() }),
  bare('source_unavailable'),
  detailed('insufficient_funds', { requiredMinor: minorAmount, availableMinor: minorAmount }),
  bare('campaign_not_found'),
  detailed('campaign_invalid_state', { state: z.string() }),
  detailed('campaign_invalid', { issues: z.array(z.string()) }),
  detailed('content_invalid', { reason: z.string() }),
  bare('task_unavailable'),
  bare('target_full'),
  bare('already_reserved'),
  bare('already_following'),
  detailed('not_eligible', { reason: z.string() }),
  detailed('reservation_limit_reached', { limit: z.number().int().positive() }),
  detailed('daily_limit_reached', { retryAt: isoTime }),
  bare('reservation_not_found'),
  bare('reservation_expired'),
  detailed('reservation_not_submittable', { state: z.string() }),
  detailed('comment_rejected', { reason: z.enum(['too_short', 'duplicate', 'banned_phrase']) }),
  bare('hold_not_found'),
  detailed('hold_not_rejectable', { state: z.string() }),
  bare('withdrawals_frozen'),
  bare('payouts_unavailable'),
  bare('provider_error'),
  bare('conflict'),
  bare('unauthorized'),
  bare('forbidden'),
  bare('two_factor_required'),
  detailed('validation_failed', {
    issues: z.array(
      z.object({ path: z.array(z.union([z.string(), z.number()])), code: z.string() }),
    ),
  }),
  detailed('rate_limited', { retryAfterSeconds: z.number().int().nonnegative() }),
  bare('not_found'),
  bare('internal'),
]);
export type ApiError = z.infer<typeof apiError>;

export const errorCode = z.enum([
  'cooldown_active',
  'eligibility_failed',
  'limit_reached',
  'account_owned_elsewhere',
  'account_already_linked',
  'linked_account_busy',
  'account_unavailable',
  'pool_exhausted',
  'claim_expired',
  'claim_not_found',
  'claim_not_verifiable',
  'claim_not_cancellable',
  'invalid_handle',
  'source_unavailable',
  'insufficient_funds',
  'campaign_not_found',
  'campaign_invalid_state',
  'campaign_invalid',
  'content_invalid',
  'task_unavailable',
  'target_full',
  'already_reserved',
  'already_following',
  'not_eligible',
  'reservation_limit_reached',
  'daily_limit_reached',
  'reservation_not_found',
  'reservation_expired',
  'reservation_not_submittable',
  'comment_rejected',
  'hold_not_found',
  'hold_not_rejectable',
  'withdrawals_frozen',
  'payouts_unavailable',
  'provider_error',
  'conflict',
  'unauthorized',
  'forbidden',
  'two_factor_required',
  'validation_failed',
  'rate_limited',
  'not_found',
  'internal',
]);
export type ErrorCode = z.infer<typeof errorCode>;

export const errorEnvelope = z.object({ error: apiError });
export type ErrorEnvelope = z.infer<typeof errorEnvelope>;
