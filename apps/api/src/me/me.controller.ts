import { meResponse, type MeResponse } from '@engagement-exchange/contracts';
import { Controller, Get, Inject, SerializeOptions } from '@nestjs/common';
import { Caller, type Principal } from '../auth/session.ts';
import type { Api, Features } from '../core/compose.ts';
import { API } from '../core/tokens.ts';

@Controller('me')
export class MeController {
  private readonly exchange: boolean;
  private readonly features: Features;

  constructor(@Inject(API) api: Api) {
    this.exchange = api.exchange !== undefined;
    this.features = api.features;
  }

  @Get()
  @SerializeOptions({ schema: meResponse })
  me(@Caller() caller: Principal): MeResponse {
    return {
      user: {
        id: caller.userId,
        email: caller.email,
        name: caller.name,
        role: caller.role,
        twoFactor: caller.twoFactor,
      },
      exchange: this.exchange,
      features: this.features,
    };
  }
}
