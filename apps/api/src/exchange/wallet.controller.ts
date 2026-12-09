import {
  cursorPage,
  payoutPage,
  payoutRequest,
  payoutResponse,
  statementPage,
  statementQuery,
  transferRequest,
  walletResponse,
  type CursorPage,
  type PayoutPage,
  type PayoutResponse,
  type StatementPage,
  type StatementQuery,
  type WalletResponse,
} from '@engagement-exchange/contracts';
import type { Exchange } from '@engagement-exchange/exchange';
import { Body, Controller, Get, Inject, Post, Query, SerializeOptions } from '@nestjs/common';
import { Caller, type Principal } from '../auth/session.ts';
import type { Api } from '../core/compose.ts';
import { API } from '../core/tokens.ts';
import { ApiError, validationFailed } from '../http/errors.ts';
import { RateLimited } from '../http/rate-limit.ts';
import { EXCHANGE } from './exchange.token.ts';
import { payoutFailure, transferFailure } from './failures.ts';
import { nextCursor, presentPayout, presentStatementLine, presentWallet } from './present.ts';

@Controller('wallet')
export class WalletController {
  private readonly exchange: Exchange;
  private readonly withdrawals: boolean;
  private readonly transfers: boolean;

  constructor(@Inject(EXCHANGE) exchange: Exchange, @Inject(API) api: Api) {
    this.exchange = exchange;
    this.withdrawals = api.features.withdrawals;
    this.transfers = api.features.walletTransfer;
  }

  @Get()
  @SerializeOptions({ schema: walletResponse })
  async wallet(@Caller() caller: Principal): Promise<WalletResponse> {
    return { wallet: presentWallet(await this.exchange.wallet.summary(caller.userId)) };
  }

  @Get('entries')
  @SerializeOptions({ schema: statementPage })
  async entries(
    @Caller() caller: Principal,
    @Query({ schema: statementQuery }) query: StatementQuery,
  ): Promise<StatementPage> {
    const lines = await this.exchange.wallet.statement(
      caller.userId,
      query.wallet,
      query.limit,
      query.cursor,
    );
    return { items: lines.map(presentStatementLine), ...nextCursor(lines, query.limit) };
  }

  @Post('transfers')
  @RateLimited('wallet-transfer')
  @SerializeOptions({ schema: walletResponse })
  async transfer(@Caller() caller: Principal, @Body() raw: unknown): Promise<WalletResponse> {
    if (!this.transfers) throw new ApiError({ code: 'not_found' });
    const parsedBody = transferRequest.safeParse(raw);
    if (!parsedBody.success) throw validationFailed(parsedBody.error.issues);
    const moved = await this.exchange.wallet.transfer({
      userId: caller.userId,
      amountMinor: BigInt(parsedBody.data.amountMinor),
      key: parsedBody.data.key,
    });
    if (!moved.ok) throw transferFailure(moved.error);
    return { wallet: presentWallet(await this.exchange.wallet.summary(caller.userId)) };
  }

  @Get('payouts')
  @SerializeOptions({ schema: payoutPage })
  async payouts(
    @Caller() caller: Principal,
    @Query({ schema: cursorPage }) query: CursorPage,
  ): Promise<PayoutPage> {
    if (!this.withdrawals) return { items: [] };
    const payouts = await this.exchange.payouts.list({
      userId: caller.userId,
      limit: query.limit,
      ...(query.cursor !== undefined && { before: query.cursor }),
    });
    return { items: payouts.map(presentPayout), ...nextCursor(payouts, query.limit) };
  }

  @Post('payouts')
  @RateLimited('request-payout')
  @SerializeOptions({ schema: payoutResponse })
  async requestPayout(@Caller() caller: Principal, @Body() raw: unknown): Promise<PayoutResponse> {
    if (!this.withdrawals) {
      const { frozen } = await this.exchange.wallet.summary(caller.userId);
      throw new ApiError({ code: frozen ? 'withdrawals_frozen' : 'payouts_unavailable' });
    }
    const parsedBody = payoutRequest.safeParse(raw);
    if (!parsedBody.success) throw validationFailed(parsedBody.error.issues);
    const body = parsedBody.data;
    const requested = await this.exchange.payouts.request({
      userId: caller.userId,
      amountMinor: BigInt(body.amountMinor),
      channel: body.channel,
      destination: body.destination,
    });
    if (!requested.ok) throw payoutFailure(requested.error);
    return { payout: presentPayout(requested.value) };
  }
}
