import { meResponse, type MeResponse } from '@engagement-exchange/contracts';
import { Controller, Get, Inject, SerializeOptions } from '@nestjs/common';
import { Caller, type Principal } from '../auth/session.ts';
import type { Exchange } from '@engagement-exchange/exchange';
import type { Api, Features } from '../core/compose.ts';
import { API } from '../core/tokens.ts';
import { presentWallet } from '../exchange/present.ts';

@Controller('me')
export class MeController {
  private readonly exchange: Exchange | undefined;
  private readonly features: Features;

  constructor(@Inject(API) api: Api) {
    this.exchange = api.exchange;
    this.features = api.features;
  }

  @Get()
  @SerializeOptions({ schema: meResponse })
  async me(@Caller() caller: Principal): Promise<MeResponse> {
    return {
      user: {
        id: caller.userId,
        email: caller.email,
        name: caller.name,
        role: caller.role,
        twoFactor: caller.twoFactor,
      },
      exchange: this.exchange !== undefined,
      features: this.features,
      ...(this.exchange !== undefined && {
        wallet: presentWallet(await this.exchange.wallet.summary(caller.userId)),
      }),
    };
  }
}
