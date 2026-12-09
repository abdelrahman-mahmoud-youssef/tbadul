import type { ApiError as ApiErrorBody, ErrorCode } from '@engagement-exchange/contracts';
import type { ClaimError } from '@engagement-exchange/social-accounts';
import {
  Catch,
  HttpException,
  type ArgumentsHost,
  type ExceptionFilter,
  type StandardSchemaValidationPipeOptions,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';

type Issue = Parameters<
  NonNullable<StandardSchemaValidationPipeOptions['exceptionFactory']>
>[0][number];

type PathSegment = NonNullable<Issue['path']>[number];

const statusOf: Readonly<Record<ErrorCode, number>> = {
  cooldown_active: 429,
  eligibility_failed: 422,
  limit_reached: 409,
  account_owned_elsewhere: 409,
  account_already_linked: 409,
  linked_account_busy: 409,
  account_unavailable: 422,
  pool_exhausted: 409,
  claim_expired: 410,
  claim_not_found: 404,
  claim_not_verifiable: 409,
  claim_not_cancellable: 409,
  invalid_handle: 422,
  source_unavailable: 503,
  insufficient_campaign_balance: 402,
  insufficient_earnings: 402,
  campaign_not_found: 404,
  campaign_invalid_state: 409,
  campaign_invalid: 422,
  content_invalid: 422,
  task_unavailable: 409,
  target_full: 409,
  already_reserved: 409,
  already_following: 409,
  not_eligible: 422,
  reservation_limit_reached: 409,
  daily_limit_reached: 429,
  reservation_not_found: 404,
  reservation_expired: 410,
  reservation_not_submittable: 409,
  comment_rejected: 422,
  hold_not_found: 404,
  hold_not_rejectable: 409,
  withdrawals_frozen: 403,
  payouts_unavailable: 503,
  platform_unavailable: 400,
  payout_below_minimum: 422,
  payout_open: 409,
  destination_not_ready: 409,
  payout_not_found: 404,
  payout_not_open: 409,
  provider_error: 502,
  conflict: 409,
  unauthorized: 401,
  forbidden: 403,
  two_factor_required: 403,
  validation_failed: 400,
  rate_limited: 429,
  not_found: 404,
  internal: 500,
};

export class ApiError extends Error {
  readonly status: number;
  readonly body: ApiErrorBody;

  constructor(body: ApiErrorBody) {
    super(body.code);
    this.status = statusOf[body.code];
    this.body = body;
  }
}

export const iso = (at: number): string => new Date(at).toISOString();

export const claimFailure = (error: ClaimError): ApiError => {
  switch (error.kind) {
    case 'invalid_handle':
      return new ApiError({ code: 'invalid_handle', details: { reason: error.reason } });
    case 'claim_limit_reached':
      return new ApiError({ code: 'limit_reached', details: { limit: error.limit } });
    case 'account_already_claimed':
      return new ApiError({ code: 'account_owned_elsewhere' });
    case 'account_already_linked':
      return new ApiError({ code: 'account_already_linked' });
    case 'linked_account_busy':
      return new ApiError({ code: 'linked_account_busy' });
    case 'version_conflict':
      return new ApiError({ code: 'conflict' });
    case 'claim_not_found':
      return new ApiError({ code: 'claim_not_found' });
    case 'claim_not_verifiable':
      return new ApiError({ code: 'claim_not_verifiable', details: { state: error.state } });
    case 'claim_not_cancellable':
      return new ApiError({ code: 'claim_not_cancellable', details: { state: error.state } });
    case 'claim_expired':
      return new ApiError({ code: 'claim_expired' });
    case 'cooldown_active':
      return new ApiError({
        code: 'cooldown_active',
        details: { retryAt: iso(error.retryAt), waitMs: error.waitMs },
      });
    case 'account_unavailable':
      return new ApiError({ code: 'account_unavailable', details: { outcome: error.outcome } });
    case 'source_unavailable':
      return new ApiError({ code: 'source_unavailable' });
    case 'no_verification_account':
      return new ApiError({ code: 'platform_unavailable' });
  }
};

const segment = (part: PathSegment): string | number => {
  const key = typeof part === 'object' ? part.key : part;
  return typeof key === 'number' ? key : String(key);
};

export const validationFailed = (issues: readonly Issue[]): ApiError =>
  new ApiError({
    code: 'validation_failed',
    details: {
      issues: issues.map((issue) => ({
        path: (issue.path ?? []).map(segment),
        code: 'code' in issue && typeof issue.code === 'string' ? issue.code : 'invalid',
      })),
    },
  });

const byStatus = (status: number): ApiError => {
  switch (status) {
    case 401:
      return new ApiError({ code: 'unauthorized' });
    case 403:
      return new ApiError({ code: 'forbidden' });
    case 404:
      return new ApiError({ code: 'not_found' });
    default:
      return status < 500
        ? new ApiError({
            code: 'validation_failed',
            details: { issues: [{ path: [], code: 'invalid_request' }] },
          })
        : new ApiError({ code: 'internal' });
  }
};

const statusCodeOf = (error: unknown): number | undefined =>
  error instanceof Error && 'statusCode' in error && typeof error.statusCode === 'number'
    ? error.statusCode
    : undefined;

export const toApiError = (error: unknown): ApiError => {
  if (error instanceof ApiError) return error;
  if (error instanceof HttpException) return byStatus(error.getStatus());
  return byStatus(statusCodeOf(error) ?? 500);
};

@Catch()
export class ErrorEnvelopeFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const failure = toApiError(error);
    if (failure.body.code === 'internal') {
      http.getRequest<FastifyRequest>().log.error({ err: error }, 'request failed');
    }
    void http.getResponse<FastifyReply>().status(failure.status).send({ error: failure.body });
  }
}
