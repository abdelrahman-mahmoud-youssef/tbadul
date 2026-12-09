import type {
  CampaignError,
  PayoutError,
  ResolveError,
  TaskError,
  TransferError,
} from '@engagement-exchange/exchange';
import { ApiError, iso } from '../http/errors.ts';

export const campaignFailure = (error: CampaignError | ResolveError): ApiError => {
  switch (error.kind) {
    case 'not_found':
      return new ApiError({ code: 'campaign_not_found' });
    case 'invalid_state':
      return new ApiError({ code: 'campaign_invalid_state', details: { state: error.state } });
    case 'invalid':
      return new ApiError({ code: 'campaign_invalid', details: { issues: [...error.issues] } });
    case 'ended':
      return new ApiError({
        code: 'campaign_invalid',
        details: { issues: ['ends_at_in_the_past'] },
      });
    case 'insufficient_funds':
      return new ApiError({
        code: 'insufficient_campaign_balance',
        details: {
          requiredMinor: error.requiredMinor.toString(),
          availableMinor: error.availableMinor.toString(),
        },
      });
    case 'content_invalid':
      return new ApiError({ code: 'content_invalid', details: { reason: error.reason } });
    case 'source_unavailable':
      return new ApiError({ code: 'source_unavailable' });
  }
};

export const taskFailure = (error: TaskError): ApiError => {
  switch (error.kind) {
    case 'task_unavailable':
    case 'target_full':
    case 'already_following':
    case 'already_reserved':
    case 'source_unavailable':
    case 'reservation_not_found':
    case 'reservation_expired':
      return new ApiError({ code: error.kind });
    case 'not_eligible':
      return new ApiError({ code: 'not_eligible', details: { reason: error.reason } });
    case 'daily_limit_reached':
      return new ApiError({
        code: 'daily_limit_reached',
        details: { retryAt: iso(error.retryAt) },
      });
    case 'reservation_limit_reached':
      return new ApiError({ code: 'reservation_limit_reached', details: { limit: error.limit } });
    case 'reservation_not_submittable':
      return new ApiError({ code: 'reservation_not_submittable', details: { state: error.state } });
    case 'cooldown_active':
      return new ApiError({
        code: 'cooldown_active',
        details: { retryAt: iso(error.retryAt), waitMs: error.waitMs },
      });
  }
};

export const payoutFailure = (error: PayoutError): ApiError => {
  switch (error.kind) {
    case 'withdrawals_frozen':
    case 'payout_open':
    case 'payout_not_found':
      return new ApiError({ code: error.kind });
    case 'payout_below_minimum':
      return new ApiError({
        code: 'payout_below_minimum',
        details: { minimumMinor: error.minimumMinor.toString() },
      });
    case 'destination_not_ready':
      return new ApiError({
        code: 'destination_not_ready',
        details: { usableAt: iso(error.usableAt) },
      });
    case 'insufficient_funds':
      return new ApiError({
        code: 'insufficient_earnings',
        details: {
          requiredMinor: error.requiredMinor.toString(),
          availableMinor: error.availableMinor.toString(),
        },
      });
    case 'payout_not_open':
      return new ApiError({ code: 'payout_not_open', details: { state: error.state } });
  }
};

export const transferFailure = (error: TransferError): ApiError =>
  error.kind === 'withdrawals_frozen'
    ? new ApiError({ code: 'withdrawals_frozen' })
    : new ApiError({
        code: 'insufficient_earnings',
        details: {
          requiredMinor: error.requiredMinor.toString(),
          availableMinor: error.availableMinor.toString(),
        },
      });
