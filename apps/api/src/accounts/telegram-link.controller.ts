import { telegramLinkResponse, type TelegramLinkResponse } from '@engagement-exchange/contracts';
import type { LinkCode } from '@engagement-exchange/social-accounts';
import { Controller, Get, Inject, Post, SerializeOptions } from '@nestjs/common';
import { Caller, type Principal } from '../auth/session.ts';
import type { Api, TelegramParts } from '../core/compose.ts';
import { API } from '../core/tokens.ts';
import { ApiError, claimFailure, iso } from '../http/errors.ts';
import { RateLimited } from '../http/rate-limit.ts';

@Controller('telegram/link')
export class TelegramLinkController {
  private readonly api: Api;

  constructor(@Inject(API) api: Api) {
    this.api = api;
  }

  private parts(): TelegramParts {
    const { telegram } = this.api;
    if (telegram === undefined) throw new ApiError({ code: 'platform_unavailable' });
    return telegram;
  }

  private present(telegram: TelegramParts, code: LinkCode | undefined): TelegramLinkResponse {
    if (code === undefined) return { link: null };
    const url = new URL(`https://t.me/${telegram.botUsername}`);
    url.searchParams.set('start', code.code);
    return { link: { url: url.toString(), expiresAt: iso(code.expiresAt) } };
  }

  @Get()
  @SerializeOptions({ schema: telegramLinkResponse })
  async current(@Caller() caller: Principal): Promise<TelegramLinkResponse> {
    const telegram = this.parts();
    return this.present(telegram, await telegram.linking.openLink(caller.userId));
  }

  @Post()
  @RateLimited('start-claim')
  @SerializeOptions({ schema: telegramLinkResponse })
  async start(@Caller() caller: Principal): Promise<TelegramLinkResponse> {
    const telegram = this.parts();
    const started = await telegram.linking.startLink(caller.userId);
    if (!started.ok) throw claimFailure(started.error);
    return this.present(telegram, started.value);
  }
}
