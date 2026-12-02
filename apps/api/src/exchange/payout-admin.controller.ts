import {
  adminPayoutPage,
  adminPayoutQuery,
  adminPayoutResponse,
  payoutFailRequest,
  payoutIdParam,
  payoutSettleRequest,
  type AdminPayoutPage,
  type AdminPayoutQuery,
  type AdminPayoutResponse,
  type PayoutFailRequest,
  type PayoutSettleRequest,
} from '@engagement-exchange/contracts';
import type { Exchange, Payout } from '@engagement-exchange/exchange';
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
import { ApiError } from '../http/errors.ts';
import { RateLimited } from '../http/rate-limit.ts';
import { EXCHANGE } from './exchange.token.ts';
import { payoutFailure } from './failures.ts';
import { nextCursor, presentAdminPayout, presentAdminPayoutRow } from './present.ts';

@Controller('admin/payouts')
@UseGuards(TwoFactorAdminGuard)
export class PayoutAdminController {
  private readonly exchange: Exchange;

  constructor(@Inject(EXCHANGE) exchange: Exchange) {
    this.exchange = exchange;
  }

  private async detail(payout: Payout): Promise<AdminPayoutResponse> {
    const user = await this.exchange.users.byId(payout.userId);
    return { payout: presentAdminPayout(payout, user?.email ?? '') };
  }

  @Get()
  @SerializeOptions({ schema: adminPayoutPage })
  async list(
    @Query({ schema: adminPayoutQuery }) query: AdminPayoutQuery,
  ): Promise<AdminPayoutPage> {
    const payouts = await this.exchange.payouts.list({
      limit: query.limit,
      ...(query.state !== undefined && { state: query.state }),
      ...(query.cursor !== undefined && { before: query.cursor }),
    });
    return {
      items: payouts.map(presentAdminPayoutRow),
      ...nextCursor(payouts, query.limit),
    };
  }

  @Get(':id')
  @SerializeOptions({ schema: adminPayoutResponse })
  async one(@Param('id', { schema: payoutIdParam }) id: string): Promise<AdminPayoutResponse> {
    const payout = await this.exchange.payouts.find(id);
    if (payout === undefined) throw new ApiError({ code: 'payout_not_found' });
    return this.detail(payout);
  }

  @Post(':id/settle')
  @HttpCode(200)
  @RateLimited('admin-moderation')
  @SerializeOptions({ schema: adminPayoutResponse })
  async settle(
    @Caller() caller: Principal,
    @Param('id', { schema: payoutIdParam }) id: string,
    @Body({ schema: payoutSettleRequest }) body: PayoutSettleRequest,
  ): Promise<AdminPayoutResponse> {
    const decided = await this.exchange.payouts.decide(
      id,
      { state: 'settled', reference: body.reference },
      caller.userId,
    );
    if (!decided.ok) throw payoutFailure(decided.error);
    return this.detail(decided.value);
  }

  @Post(':id/fail')
  @HttpCode(200)
  @RateLimited('admin-moderation')
  @SerializeOptions({ schema: adminPayoutResponse })
  async fail(
    @Caller() caller: Principal,
    @Param('id', { schema: payoutIdParam }) id: string,
    @Body({ schema: payoutFailRequest }) body: PayoutFailRequest,
  ): Promise<AdminPayoutResponse> {
    const decided = await this.exchange.payouts.decide(
      id,
      { state: 'failed', reason: body.reason },
      caller.userId,
    );
    if (!decided.ok) throw payoutFailure(decided.error);
    return this.detail(decided.value);
  }
}
