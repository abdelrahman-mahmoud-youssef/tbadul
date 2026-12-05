import { Module } from '@nestjs/common';
import { ClaimsController } from './claims.controller.ts';
import { TelegramLinkController } from './telegram-link.controller.ts';

@Module({ controllers: [ClaimsController, TelegramLinkController] })
export class AccountsModule {}
