import {
  claimIdParam,
  claimResponse,
  hideRequest,
  linkedAccountsResponse,
  startClaimRequest,
  verifyClaimResponse,
  type ClaimResponse,
  type HideRequest,
  type LinkedAccountsResponse,
  type StartClaimRequest,
  type VerifyClaimResponse,
} from '@engagement-exchange/contracts';
import { claimId, type SocialAccounts } from '@engagement-exchange/social-accounts';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Patch,
  SerializeOptions,
} from '@nestjs/common';
import { Caller, type Principal } from '../auth/session.ts';
import { platformLive, requirePlatform, type Api } from '../core/compose.ts';
import { API } from '../core/tokens.ts';
import { ApiError, claimFailure, iso } from '../http/errors.ts';
import { RateLimited } from '../http/rate-limit.ts';
import { presentClaim, presentPlatformAccounts } from './present.ts';

@Controller()
export class ClaimsController {
  private readonly social: SocialAccounts;

  private readonly features: Api['features'];

  constructor(@Inject(API) api: Api) {
    this.social = api.socialAccounts;
    this.features = api.features;
  }

  @Get('linked-accounts')
  @SerializeOptions({ schema: linkedAccountsResponse })
  async linkedAccounts(@Caller() caller: Principal): Promise<LinkedAccountsResponse> {
    const platforms = await this.social.listLinkedAccounts({ userId: caller.userId });
    return {
      platforms: platforms
        .filter((entry) => platformLive(this.features, entry.platform))
        .map(presentPlatformAccounts),
    };
  }

  @Post('claims')
  @RateLimited('start-claim')
  @SerializeOptions({ schema: claimResponse })
  async start(
    @Caller() caller: Principal,
    @Body({ schema: startClaimRequest }) body: StartClaimRequest,
  ): Promise<ClaimResponse> {
    requirePlatform(this.features, body.platform);
    const started = await this.social.startAccountClaim({ userId: caller.userId, ...body });
    if (!started.ok) throw claimFailure(started.error);
    const claim = started.value;
    if (claim.state === 'eligibility_failed') {
      throw new ApiError({
        code: 'eligibility_failed',
        details: { claimId: claim.id, results: [...claim.eligibility.results] },
      });
    }
    if (claim.rejection === 'pool_exhausted') throw new ApiError({ code: 'pool_exhausted' });
    return { claim: presentClaim(claim) };
  }

  @Get('claims/:id')
  @SerializeOptions({ schema: claimResponse })
  async get(
    @Caller() caller: Principal,
    @Param('id', { schema: claimIdParam }) id: string,
  ): Promise<ClaimResponse> {
    const found = await this.social.getAccountClaim({
      userId: caller.userId,
      claimId: claimId(id),
    });
    if (!found.ok) throw claimFailure(found.error);
    return { claim: presentClaim(found.value) };
  }

  @Post('claims/:id/verify')
  @HttpCode(200)
  @RateLimited('verify-claim')
  @SerializeOptions({ schema: verifyClaimResponse })
  async verify(
    @Caller() caller: Principal,
    @Param('id', { schema: claimIdParam }) id: string,
  ): Promise<VerifyClaimResponse> {
    const verified = await this.social.verifyAccountClaim({
      userId: caller.userId,
      claimId: claimId(id),
    });
    if (!verified.ok) throw claimFailure(verified.error);
    const { outcome, claim } = verified.value;
    if (outcome === 'source_error') throw new ApiError({ code: 'source_unavailable' });
    return { outcome, claim: presentClaim(claim), nextAllowedAt: iso(claim.nextVerifyAt) };
  }

  @Delete('claims/:id')
  @SerializeOptions({ schema: claimResponse })
  async cancel(
    @Caller() caller: Principal,
    @Param('id', { schema: claimIdParam }) id: string,
  ): Promise<ClaimResponse> {
    const cancelled = await this.social.cancelAccountClaim({
      userId: caller.userId,
      claimId: claimId(id),
    });
    if (!cancelled.ok) throw claimFailure(cancelled.error);
    return { claim: presentClaim(cancelled.value) };
  }

  @Delete('linked-accounts/:id')
  @SerializeOptions({ schema: claimResponse })
  async removeLinked(
    @Caller() caller: Principal,
    @Param('id', { schema: claimIdParam }) id: string,
  ): Promise<ClaimResponse> {
    const removed = await this.social.removeLinkedAccount({
      userId: caller.userId,
      claimId: claimId(id),
    });
    if (!removed.ok) throw claimFailure(removed.error);
    return { claim: presentClaim(removed.value) };
  }

  @Patch('linked-accounts/:id/hidden')
  @HttpCode(200)
  @SerializeOptions({ schema: hideRequest })
  async hideLinked(
    @Caller() caller: Principal,
    @Param('id', { schema: claimIdParam }) id: string,
    @Body({ schema: hideRequest }) body: HideRequest,
  ): Promise<HideRequest> {
    if (!this.features.accountHide) throw new ApiError({ code: 'not_found' });
    const hidden = await this.social.hideLinkedAccount({
      userId: caller.userId,
      claimId: claimId(id),
      hidden: body.hidden,
    });
    if (!hidden.ok) throw claimFailure(hidden.error);
    return { hidden: hidden.value };
  }
}
