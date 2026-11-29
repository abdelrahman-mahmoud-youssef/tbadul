import {
  cursorPage,
  payoutPage,
  statementPage,
  walletResponse,
  type CursorPage,
  type PayoutPage,
  type StatementPage,
  type WalletResponse,
} from '@engagement-exchange/contracts';
import type { Exchange } from '@engagement-exchange/exchange';
import { Controller, Get, Inject, Post, Query, SerializeOptions } from '@nestjs/common';
import { Caller, type Principal } from '../auth/session.ts';
import { ApiError } from '../http/errors.ts';
import { RateLimited } from '../http/rate-limit.ts';
import { EXCHANGE } from './exchange.token.ts';
import { nextCursor, presentStatementLine, presentWallet } from './present.ts';

@Controller('wallet')
export class WalletController {
  private readonly exchange: Exchange;

  constructor(@Inject(EXCHANGE) exchange: Exchange) {
    this.exchange = exchange;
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
    @Query({ schema: cursorPage }) query: CursorPage,
  ): Promise<StatementPage> {
    const lines = await this.exchange.wallet.statement(caller.userId, query.limit, query.cursor);
    return { items: lines.map(presentStatementLine), ...nextCursor(lines, query.limit) };
  }

  @Get('payouts')
  @SerializeOptions({ schema: payoutPage })
  payouts(): PayoutPage {
    return { items: [] };
  }

  @Post('payouts')
  @RateLimited('request-payout')
  async requestPayout(@Caller() caller: Principal): Promise<never> {
    const { frozen } = await this.exchange.wallet.summary(caller.userId);
    throw new ApiError({ code: frozen ? 'withdrawals_frozen' : 'payouts_unavailable' });
  }
}
