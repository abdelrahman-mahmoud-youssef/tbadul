import {
  adminCampaignPage,
  adminCampaignQuery,
  adminCampaignResponse,
  campaignIdParam,
  opsResponse,
  reconcileResponse,
  type AdminCampaignPage,
  type AdminCampaignQuery,
  type AdminCampaignResponse,
  type OpsResponse,
  type ReconcileResponse,
  adjustmentRequest,
  adjustmentResponse,
  adminUserParam,
  adminUserQuery,
  adminUserResponse,
  adminUserSearch,
  adminUserSearchQuery,
  reasonRequest,
  userExchangeSummary,
  type AdjustmentRequest,
  type AdjustmentResponse,
  type AdminUserQuery,
  type AdminUserResponse,
  type AdminUserSearch,
  type AdminUserSearchQuery,
  type ReasonRequest,
  type UserExchangeSummary,
} from '@engagement-exchange/contracts';
import type { Campaign, Exchange } from '@engagement-exchange/exchange';
import type { CampaignError } from '@engagement-exchange/exchange';
import type { Result } from '@engagement-exchange/verification';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  SerializeOptions,
  UseGuards,
} from '@nestjs/common';
import { Caller, TwoFactorAdminGuard, type Principal } from '../auth/session.ts';
import type { Api } from '../core/compose.ts';
import { API } from '../core/tokens.ts';
import { ApiError, iso } from '../http/errors.ts';
import { RateLimited } from '../http/rate-limit.ts';
import { EXCHANGE } from './exchange.token.ts';
import { campaignFailure } from './failures.ts';
import { nextCursor, presentWallet, presentWithProgress } from './present.ts';

@Controller('admin')
@UseGuards(TwoFactorAdminGuard)
export class ExchangeAdminController {
  private readonly exchange: Exchange;
  private readonly api: Api;

  constructor(@Inject(EXCHANGE) exchange: Exchange, @Inject(API) api: Api) {
    this.exchange = exchange;
    this.api = api;
  }

  private async moderated(
    changed: Result<Campaign, CampaignError>,
  ): Promise<AdminCampaignResponse> {
    if (!changed.ok) throw campaignFailure(changed.error);
    return { campaign: await presentWithProgress(this.exchange, changed.value) };
  }

  @Get('campaigns')
  @SerializeOptions({ schema: adminCampaignPage })
  async campaigns(
    @Query({ schema: adminCampaignQuery }) query: AdminCampaignQuery,
  ): Promise<AdminCampaignPage> {
    const campaigns = await this.exchange.campaigns.list({
      limit: query.limit,
      ...(query.state !== undefined && { state: query.state }),
      ...(query.cursor !== undefined && { before: query.cursor }),
    });
    return {
      items: await Promise.all(
        campaigns.map(async (campaign) => ({
          campaign: await presentWithProgress(this.exchange, campaign),
          advertiserUserId: campaign.advertiserUserId,
        })),
      ),
      ...nextCursor(campaigns, query.limit),
    };
  }

  @Post('campaigns/:id/suspend')
  @HttpCode(200)
  @RateLimited('admin-moderation')
  @SerializeOptions({ schema: adminCampaignResponse })
  async suspend(
    @Param('id', { schema: campaignIdParam }) id: string,
    @Body({ schema: reasonRequest }) body: ReasonRequest,
  ): Promise<AdminCampaignResponse> {
    return this.moderated(await this.exchange.campaigns.suspend(id, body.reason));
  }

  @Post('campaigns/:id/unsuspend')
  @HttpCode(200)
  @RateLimited('admin-moderation')
  @SerializeOptions({ schema: adminCampaignResponse })
  async unsuspend(
    @Param('id', { schema: campaignIdParam }) id: string,
  ): Promise<AdminCampaignResponse> {
    return this.moderated(await this.exchange.campaigns.lift(id));
  }

  @Get('ops')
  @SerializeOptions({ schema: opsResponse })
  async ops(): Promise<OpsResponse> {
    const now = Date.now();
    const startOfDay = now - (now % 86_400_000);
    const [summary, budgets] = await Promise.all([
      this.exchange.ops.summary(now, now - 86_400_000),
      Promise.all(
        this.api.budgets.map(async ([source, budget]) => ({
          source,
          unit: budget.unit,
          used: await this.api.spend.spentSince(source, budget.unit, startOfDay),
          daily: budget.daily,
        })),
      ),
    ]);
    return {
      queueDepth: summary.dueRechecks,
      rechecks: summary.checkOutcomes,
      budgets,
      ...(summary.invariantRun !== undefined && {
        invariantRun: {
          at: iso(summary.invariantRun.at),
          ok: summary.invariantRun.ok,
          checks: [...summary.invariantRun.checks],
        },
      }),
    };
  }

  @Post('ops/reconcile')
  @HttpCode(200)
  @RateLimited('admin-reconcile')
  @SerializeOptions({ schema: reconcileResponse })
  async reconcile(): Promise<ReconcileResponse> {
    const run = await this.exchange.reconcile();
    return {
      invariantRun: {
        at: iso(Date.now()),
        ok: run.ok,
        checks: run.checks.map(({ id, violations }) => ({ id, violations })),
      },
    };
  }

  private async summary(userId: string): Promise<UserExchangeSummary> {
    if ((await this.exchange.users.byId(userId)) === undefined) {
      throw new ApiError({ code: 'not_found' });
    }
    const [trust, wallet] = await Promise.all([
      this.exchange.trust.summary(userId),
      this.exchange.wallet.summary(userId),
    ]);
    return {
      strikes: trust.strikes.map((strike) => ({
        id: strike.id,
        reason: strike.reason,
        createdAt: iso(strike.at),
      })),
      ...(trust.freeze !== undefined && {
        freeze: {
          id: trust.freeze.id,
          reason: trust.freeze.reason,
          createdAt: iso(trust.freeze.at),
        },
      }),
      wallet: presentWallet(wallet),
    };
  }

  @Get('users/search')
  @SerializeOptions({ schema: adminUserSearch })
  async searchUsers(
    @Query({ schema: adminUserSearchQuery }) query: AdminUserSearchQuery,
  ): Promise<AdminUserSearch> {
    return { items: [...(await this.exchange.users.search(query.q, 20))] };
  }

  @Get('users')
  @SerializeOptions({ schema: adminUserResponse })
  async findUser(
    @Query({ schema: adminUserQuery }) query: AdminUserQuery,
  ): Promise<AdminUserResponse> {
    const user = await this.exchange.users.byEmail(query.email);
    if (user === undefined) throw new ApiError({ code: 'not_found' });
    return { user };
  }

  @Get('users/:id/exchange')
  @SerializeOptions({ schema: userExchangeSummary })
  userSummary(@Param('id', { schema: adminUserParam }) id: string): Promise<UserExchangeSummary> {
    return this.summary(id);
  }

  @Post('users/:id/freeze')
  @HttpCode(200)
  @RateLimited('admin-trust')
  @SerializeOptions({ schema: userExchangeSummary })
  async freeze(
    @Param('id', { schema: adminUserParam }) id: string,
    @Body({ schema: reasonRequest }) body: ReasonRequest,
  ): Promise<UserExchangeSummary> {
    await this.summary(id);
    await this.exchange.trust.freeze(id, body.reason);
    return this.summary(id);
  }

  @Post('users/:id/unfreeze')
  @HttpCode(200)
  @RateLimited('admin-trust')
  @SerializeOptions({ schema: userExchangeSummary })
  async unfreeze(
    @Caller() caller: Principal,
    @Param('id', { schema: adminUserParam }) id: string,
  ): Promise<UserExchangeSummary> {
    await this.summary(id);
    await this.exchange.trust.lift(id, caller.userId);
    return this.summary(id);
  }

  @Post('adjustments')
  @RateLimited('admin-credit')
  @SerializeOptions({ schema: adjustmentResponse })
  async adjust(
    @Caller() caller: Principal,
    @Body({ schema: adjustmentRequest }) body: AdjustmentRequest,
  ): Promise<AdjustmentResponse> {
    await this.summary(body.userId);
    const credited = await this.exchange.trust.credit({
      reference: body.reference,
      userId: body.userId,
      amountMinor: BigInt(body.amountMinor),
      wallet: body.wallet,
      memo: body.memo,
      actorUserId: caller.userId,
    });
    if (credited.ok) return { entryId: credited.value };
    if (credited.error.kind === 'zero_amount') {
      throw new ApiError({
        code: 'validation_failed',
        details: { issues: [{ path: ['amountMinor'], code: 'zero_amount' }] },
      });
    }
    const summary = await this.exchange.wallet.summary(body.userId);
    throw new ApiError({
      code: body.wallet === 'campaign' ? 'insufficient_campaign_balance' : 'insufficient_earnings',
      details: {
        requiredMinor: body.amountMinor.replace('-', ''),
        availableMinor: (body.wallet === 'campaign'
          ? summary.campaignMinor
          : summary.earningsMinor
        ).toString(),
      },
    });
  }
}
