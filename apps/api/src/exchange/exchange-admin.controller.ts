import {
  adjustmentRequest,
  adjustmentResponse,
  adminUserParam,
  adminUserQuery,
  adminUserResponse,
  reasonRequest,
  userExchangeSummary,
  type AdjustmentRequest,
  type AdjustmentResponse,
  type AdminUserQuery,
  type AdminUserResponse,
  type ReasonRequest,
  type UserExchangeSummary,
} from '@engagement-exchange/contracts';
import type { Exchange } from '@engagement-exchange/exchange';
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
import { ApiError, iso } from '../http/errors.ts';
import { RateLimited } from '../http/rate-limit.ts';
import { EXCHANGE } from './exchange.token.ts';
import { presentWallet } from './present.ts';

@Controller('admin')
@UseGuards(TwoFactorAdminGuard)
export class ExchangeAdminController {
  private readonly exchange: Exchange;

  constructor(@Inject(EXCHANGE) exchange: Exchange) {
    this.exchange = exchange;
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
    const { availableMinor } = await this.exchange.wallet.summary(body.userId);
    throw new ApiError({
      code: 'insufficient_funds',
      details: {
        requiredMinor: body.amountMinor.replace('-', ''),
        availableMinor: availableMinor.toString(),
      },
    });
  }
}
