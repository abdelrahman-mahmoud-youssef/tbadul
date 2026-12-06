import {
  campaignAnalyticsResponse,
  campaignIdParam,
  campaignListQuery,
  campaignPage,
  campaignRequest,
  campaignResponse,
  cancelCampaignResponse,
  fundCampaignResponse,
  holdListQuery,
  holdPage,
  pricingResponse,
  type CampaignListQuery,
  type CampaignAnalyticsResponse,
  type CampaignPage,
  type CampaignRequest,
  type CampaignResponse,
  type CancelCampaignResponse,
  type FundCampaignResponse,
  type HoldListQuery,
  type HoldPage,
  type Platform,
  type PricingResponse,
} from '@engagement-exchange/contracts';
import type { Campaign, Exchange, TargetRequest } from '@engagement-exchange/exchange';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  SerializeOptions,
} from '@nestjs/common';
import { Caller, type Principal } from '../auth/session.ts';
import { requirePlatform, type Api } from '../core/compose.ts';
import { API } from '../core/tokens.ts';
import { ApiError } from '../http/errors.ts';
import { RateLimited } from '../http/rate-limit.ts';
import { campaignFailure } from './failures.ts';
import { EXCHANGE } from './exchange.token.ts';
import { money, nextCursor, presentHold, presentWallet, presentWithProgress } from './present.ts';

const targetsOf = (body: CampaignRequest): readonly TargetRequest[] =>
  body.targets.map((target) => {
    const priced = {
      slots: target.slots,
      ...(target.rewardMinor !== undefined && { rewardMinor: BigInt(target.rewardMinor) }),
    };
    return target.kind === 'follow'
      ? { ...priced, kind: 'follow', account: target.account }
      : { ...priced, kind: target.kind, url: target.url };
  });

const specOf = (body: CampaignRequest) => ({
  platform: body.platform,
  title: body.title,
  endsAt: body.endsAt === undefined ? null : Date.parse(body.endsAt),
  targets: targetsOf(body),
});

const followOnlyPlatforms: readonly Platform[] = ['instagram', 'youtube'];

const followsOnly = (body: CampaignRequest): void => {
  if (
    followOnlyPlatforms.includes(body.platform) &&
    body.targets.some((target) => target.kind !== 'follow')
  ) {
    throw new ApiError({
      code: 'campaign_invalid',
      details: { issues: [`${body.platform}_follow_only`] },
    });
  }
};

@Controller('campaigns')
export class CampaignsController {
  private readonly exchange: Exchange;

  private readonly analyticsEnabled: boolean;
  private readonly features: Api['features'];

  constructor(@Inject(EXCHANGE) exchange: Exchange, @Inject(API) api: Api) {
    this.exchange = exchange;
    this.analyticsEnabled = api.features.campaignAnalytics;
    this.features = api.features;
  }

  private present(campaign: Campaign) {
    return presentWithProgress(this.exchange, campaign);
  }

  private async owned(id: string, caller: Principal): Promise<Campaign> {
    const found = await this.exchange.campaigns.get(id, caller.userId);
    if (!found.ok) throw campaignFailure(found.error);
    return found.value;
  }

  @Post()
  @RateLimited('create-campaign')
  @SerializeOptions({ schema: campaignResponse })
  async create(
    @Caller() caller: Principal,
    @Body({ schema: campaignRequest }) body: CampaignRequest,
  ): Promise<CampaignResponse> {
    requirePlatform(this.features, body.platform);
    followsOnly(body);
    const created = await this.exchange.campaigns.create({
      advertiserUserId: caller.userId,
      ...specOf(body),
    });
    if (!created.ok) throw campaignFailure(created.error);
    return { campaign: await this.present(created.value) };
  }

  @Get('pricing')
  @SerializeOptions({ schema: pricingResponse })
  pricing(): PricingResponse {
    const { feeRateBps, feeMinMinor, rewardMinMinor } = this.exchange.pricing;
    return {
      feeRateBps: Number(feeRateBps),
      feeMin: money(feeMinMinor),
      rewardMin: {
        follow: money(rewardMinMinor.follow),
        like: money(rewardMinMinor.like),
        comment: money(rewardMinMinor.comment),
      },
    };
  }

  @Get()
  @SerializeOptions({ schema: campaignPage })
  async list(
    @Caller() caller: Principal,
    @Query({ schema: campaignListQuery }) query: CampaignListQuery,
  ): Promise<CampaignPage> {
    const campaigns = await this.exchange.campaigns.list({
      advertiserUserId: caller.userId,
      limit: query.limit,
      ...(query.state !== undefined && { state: query.state }),
      ...(query.cursor !== undefined && { before: query.cursor }),
    });
    return {
      items: await Promise.all(campaigns.map((campaign) => this.present(campaign))),
      ...nextCursor(campaigns, query.limit),
    };
  }

  @Get(':id')
  @SerializeOptions({ schema: campaignResponse })
  async get(
    @Caller() caller: Principal,
    @Param('id', { schema: campaignIdParam }) id: string,
  ): Promise<CampaignResponse> {
    return { campaign: await this.present(await this.owned(id, caller)) };
  }

  @Get(':id/analytics')
  @SerializeOptions({ schema: campaignAnalyticsResponse })
  async analytics(
    @Caller() caller: Principal,
    @Param('id', { schema: campaignIdParam }) id: string,
  ): Promise<CampaignAnalyticsResponse> {
    if (!this.analyticsEnabled) throw new ApiError({ code: 'not_found' });
    await this.owned(id, caller);
    const { spentMinor, refundedMinor, days, ...counts } = await this.exchange.campaigns.analytics(
      id,
      30,
    );
    return {
      analytics: {
        ...counts,
        days: [...days],
        spent: money(spentMinor),
        refunded: money(refundedMinor),
      },
    };
  }

  @Patch(':id')
  @RateLimited('edit-campaign')
  @SerializeOptions({ schema: campaignResponse })
  async edit(
    @Caller() caller: Principal,
    @Param('id', { schema: campaignIdParam }) id: string,
    @Body({ schema: campaignRequest }) body: CampaignRequest,
  ): Promise<CampaignResponse> {
    requirePlatform(this.features, body.platform);
    followsOnly(body);
    const edited = await this.exchange.campaigns.edit(id, caller.userId, specOf(body));
    if (!edited.ok) throw campaignFailure(edited.error);
    return { campaign: await this.present(edited.value) };
  }

  @Delete(':id')
  @SerializeOptions({ schema: campaignResponse })
  async discard(
    @Caller() caller: Principal,
    @Param('id', { schema: campaignIdParam }) id: string,
  ): Promise<CampaignResponse> {
    const discarded = await this.exchange.campaigns.discard(id, caller.userId);
    if (!discarded.ok) throw campaignFailure(discarded.error);
    return { campaign: await this.present(discarded.value) };
  }

  @Post(':id/fund')
  @HttpCode(200)
  @RateLimited('fund-campaign')
  @SerializeOptions({ schema: fundCampaignResponse })
  async fund(
    @Caller() caller: Principal,
    @Param('id', { schema: campaignIdParam }) id: string,
  ): Promise<FundCampaignResponse> {
    const funded = await this.exchange.campaigns.fund(id, caller.userId);
    if (!funded.ok) throw campaignFailure(funded.error);
    return {
      campaign: await this.present(funded.value),
      wallet: presentWallet(await this.exchange.wallet.summary(caller.userId)),
    };
  }

  @Post(':id/pause')
  @HttpCode(200)
  @RateLimited('change-campaign')
  @SerializeOptions({ schema: campaignResponse })
  async pause(
    @Caller() caller: Principal,
    @Param('id', { schema: campaignIdParam }) id: string,
  ): Promise<CampaignResponse> {
    const paused = await this.exchange.campaigns.pause(id, caller.userId);
    if (!paused.ok) throw campaignFailure(paused.error);
    return { campaign: await this.present(paused.value) };
  }

  @Post(':id/resume')
  @HttpCode(200)
  @RateLimited('change-campaign')
  @SerializeOptions({ schema: campaignResponse })
  async resume(
    @Caller() caller: Principal,
    @Param('id', { schema: campaignIdParam }) id: string,
  ): Promise<CampaignResponse> {
    const resumed = await this.exchange.campaigns.resume(id, caller.userId);
    if (!resumed.ok) throw campaignFailure(resumed.error);
    return { campaign: await this.present(resumed.value) };
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @RateLimited('change-campaign')
  @SerializeOptions({ schema: cancelCampaignResponse })
  async cancel(
    @Caller() caller: Principal,
    @Param('id', { schema: campaignIdParam }) id: string,
  ): Promise<CancelCampaignResponse> {
    const cancelled = await this.exchange.campaigns.cancel(id, caller.userId);
    if (!cancelled.ok) throw campaignFailure(cancelled.error);
    return {
      campaign: await this.present(cancelled.value.campaign),
      refunded: money(cancelled.value.refundedMinor),
    };
  }

  @Get(':id/holds')
  @SerializeOptions({ schema: holdPage })
  async holds(
    @Caller() caller: Principal,
    @Param('id', { schema: campaignIdParam }) id: string,
    @Query({ schema: holdListQuery }) query: HoldListQuery,
  ): Promise<HoldPage> {
    await this.owned(id, caller);
    const holds = await this.exchange.campaigns.holds({
      campaignId: id,
      limit: query.limit,
      ...(query.state !== undefined && { state: query.state }),
      ...(query.cursor !== undefined && { before: query.cursor }),
    });
    return { items: holds.map(presentHold), ...nextCursor(holds, query.limit) };
  }
}
