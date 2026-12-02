import { featuresResponse, type FeaturesResponse } from '@engagement-exchange/contracts';
import { Controller, Get, Inject, SerializeOptions } from '@nestjs/common';
import { Public } from '../auth/session.ts';
import type { Api } from '../core/compose.ts';
import { API } from '../core/tokens.ts';

@Controller('features')
@Public()
export class FeaturesController {
  private readonly answer: FeaturesResponse;

  constructor(@Inject(API) api: Api) {
    this.answer = { features: api.features };
  }

  @Get()
  @SerializeOptions({ schema: featuresResponse })
  features(): FeaturesResponse {
    return this.answer;
  }
}
