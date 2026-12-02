import { Module } from '@nestjs/common';
import { FeaturesController } from './features.controller.ts';
import { MeController } from './me.controller.ts';

@Module({ controllers: [MeController, FeaturesController] })
export class MeModule {}
