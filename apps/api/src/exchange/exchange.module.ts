import type { Exchange } from '@engagement-exchange/exchange';
import { Module, type DynamicModule } from '@nestjs/common';
import { AnnouncementAdminController, AnnouncementController } from './announcements.controller.ts';
import { CampaignsController } from './campaigns.controller.ts';
import { ExchangeAdminController } from './exchange-admin.controller.ts';
import { NotificationsController } from './notifications.controller.ts';
import { PayoutAdminController } from './payout-admin.controller.ts';
import { EXCHANGE } from './exchange.token.ts';
import { TasksController } from './tasks.controller.ts';
import { WalletController } from './wallet.controller.ts';

@Module({})
export class ExchangeModule {
  static with(exchange: Exchange): DynamicModule {
    return {
      module: ExchangeModule,
      controllers: [
        CampaignsController,
        WalletController,
        TasksController,
        ExchangeAdminController,
        PayoutAdminController,
        NotificationsController,
        AnnouncementController,
        AnnouncementAdminController,
      ],
      providers: [{ provide: EXCHANGE, useValue: exchange }],
    };
  }
}
