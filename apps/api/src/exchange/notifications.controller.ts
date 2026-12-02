import {
  cursorPage,
  notificationIdParam,
  notificationPage,
  unreadNotifications,
  type CursorPage,
  type NotificationPage,
  type UnreadNotifications,
} from '@engagement-exchange/contracts';
import type { Exchange, Notification } from '@engagement-exchange/exchange';
import {
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  SerializeOptions,
} from '@nestjs/common';
import { Caller, type Principal } from '../auth/session.ts';
import type { Api } from '../core/compose.ts';
import { API } from '../core/tokens.ts';
import { ApiError, iso } from '../http/errors.ts';
import { EXCHANGE } from './exchange.token.ts';
import { money, nextCursor } from './present.ts';

const present = (item: Notification) => ({
  id: item.id,
  kind: item.kind,
  ...(item.amountMinor !== null && { amount: money(item.amountMinor) }),
  ...(item.reason !== null && { reason: item.reason }),
  ...(item.subjectId !== null && { subjectId: item.subjectId }),
  ...(item.title !== null && { title: item.title }),
  createdAt: iso(item.createdAt),
  read: item.readAt !== null,
});

@Controller('notifications')
export class NotificationsController {
  private readonly exchange: Exchange;
  private readonly enabled: boolean;

  constructor(@Inject(EXCHANGE) exchange: Exchange, @Inject(API) api: Api) {
    this.exchange = exchange;
    this.enabled = api.features.notifications;
  }

  private guard(): void {
    if (!this.enabled) throw new ApiError({ code: 'not_found' });
  }

  @Get()
  @SerializeOptions({ schema: notificationPage })
  async list(
    @Caller() caller: Principal,
    @Query({ schema: cursorPage }) query: CursorPage,
  ): Promise<NotificationPage> {
    this.guard();
    const items = await this.exchange.notifications.list(caller.userId, query.limit, query.cursor);
    return { items: items.map(present), ...nextCursor(items, query.limit) };
  }

  @Get('unread')
  @SerializeOptions({ schema: unreadNotifications })
  async unread(@Caller() caller: Principal): Promise<UnreadNotifications> {
    this.guard();
    return { unread: await this.exchange.notifications.unread(caller.userId) };
  }

  @Post('read-all')
  @HttpCode(200)
  @SerializeOptions({ schema: unreadNotifications })
  async readAll(@Caller() caller: Principal): Promise<UnreadNotifications> {
    this.guard();
    await this.exchange.notifications.markAllRead(caller.userId);
    return { unread: 0 };
  }

  @Post(':id/read')
  @HttpCode(200)
  @SerializeOptions({ schema: unreadNotifications })
  async read(
    @Caller() caller: Principal,
    @Param('id', { schema: notificationIdParam }) id: string,
  ): Promise<UnreadNotifications> {
    this.guard();
    await this.exchange.notifications.markRead(caller.userId, id);
    return { unread: await this.exchange.notifications.unread(caller.userId) };
  }
}
