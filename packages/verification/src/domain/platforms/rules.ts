import type { z } from 'zod';
import type { Platform } from '../platform.ts';
import { instagram } from './instagram.ts';
import { telegram } from './telegram.ts';
import { tiktok } from './tiktok.ts';
import { youtube } from './youtube.ts';

export interface PlatformRules {
  readonly handle: z.ZodType<string, string>;
  readonly contentId: z.ZodType<string, string>;
  readonly follows: 'list' | 'membership';
}

export const rulesFor: Readonly<Record<Platform, PlatformRules>> = {
  tiktok,
  instagram,
  telegram,
  youtube,
};

export const followsReadList = (platform: Platform): boolean =>
  rulesFor[platform].follows === 'list';
