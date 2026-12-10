import {
  announcementIdParam,
  announcementRequest,
  announcementResponse,
  type AnnouncementRequest,
  type AnnouncementResponse,
} from '@engagement-exchange/contracts';
import type { Announcement, Exchange } from '@engagement-exchange/exchange';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  SerializeOptions,
  UseGuards,
} from '@nestjs/common';
import { Caller, TwoFactorAdminGuard, type Principal } from '../auth/session.ts';
import type { Api } from '../core/compose.ts';
import { API } from '../core/tokens.ts';
import { ApiError } from '../http/errors.ts';
import { RateLimited } from '../http/rate-limit.ts';
import { EXCHANGE } from './exchange.token.ts';

const present = (announcement: Announcement | undefined): AnnouncementResponse => ({
  announcement:
    announcement === undefined
      ? null
      : {
          id: announcement.id,
          body: announcement.body,
          ...(announcement.link !== null && { link: announcement.link }),
        },
});

const banner = (api: Api) => () => {
  if (!api.features.announcementBanner) throw new ApiError({ code: 'not_found' });
};

@Controller('announcement')
export class AnnouncementController {
  private readonly exchange: Exchange;
  private readonly guard: () => void;

  constructor(@Inject(EXCHANGE) exchange: Exchange, @Inject(API) api: Api) {
    this.exchange = exchange;
    this.guard = banner(api);
  }

  @Get()
  @SerializeOptions({ schema: announcementResponse })
  async shown(@Caller() caller: Principal): Promise<AnnouncementResponse> {
    this.guard();
    return present(await this.exchange.announcements.shownTo(caller.userId));
  }

  @Post(':id/dismiss')
  @HttpCode(204)
  async dismiss(
    @Caller() caller: Principal,
    @Param('id', { schema: announcementIdParam }) id: string,
  ): Promise<void> {
    this.guard();
    if (!(await this.exchange.announcements.dismiss(caller.userId, id))) {
      throw new ApiError({ code: 'not_found' });
    }
  }
}

@Controller('admin/announcement')
@UseGuards(TwoFactorAdminGuard)
export class AnnouncementAdminController {
  private readonly exchange: Exchange;
  private readonly guard: () => void;

  constructor(@Inject(EXCHANGE) exchange: Exchange, @Inject(API) api: Api) {
    this.exchange = exchange;
    this.guard = banner(api);
  }

  @Get()
  @SerializeOptions({ schema: announcementResponse })
  async live(): Promise<AnnouncementResponse> {
    this.guard();
    return present(await this.exchange.announcements.live());
  }

  @Put()
  @RateLimited('admin-announcement')
  @SerializeOptions({ schema: announcementResponse })
  async publish(
    @Caller() caller: Principal,
    @Body({ schema: announcementRequest }) body: AnnouncementRequest,
  ): Promise<AnnouncementResponse> {
    this.guard();
    return present(
      await this.exchange.announcements.publish({
        body: body.body,
        link: body.link ?? null,
        createdBy: caller.userId,
      }),
    );
  }

  @Delete()
  @HttpCode(204)
  async retire(): Promise<void> {
    this.guard();
    await this.exchange.announcements.retire();
  }
}
