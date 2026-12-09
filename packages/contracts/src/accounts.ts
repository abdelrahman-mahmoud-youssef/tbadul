import { z } from 'zod';
import { claim } from './claims.ts';
import { isoTime, platform, userRole } from './vocabulary.ts';
import { wallet } from './wallet.ts';

const off = z.boolean().default(false);

export const features = z.object({
  withdrawals: off,
  notifications: off,
  feedFilters: off,
  campaignAnalytics: off,
  settings: off,
  landing: off,
  instagram: off,
  telegram: off,
  youtube: off,
  walletTransfer: off,
});
export type Features = z.infer<typeof features>;

export const featuresResponse = z.object({ features });
export type FeaturesResponse = z.infer<typeof featuresResponse>;

export const meResponse = z.object({
  user: z.object({
    id: z.uuid(),
    email: z.email(),
    name: z.string(),
    role: userRole,
    twoFactor: z.boolean(),
  }),
  exchange: z.boolean(),
  features: features.default(features.parse({})),
  wallet: wallet.optional(),
});
export type MeResponse = z.infer<typeof meResponse>;

export const linkedAccount = z.object({ handle: z.string(), linkedAt: isoTime, claimId: z.uuid() });
export type LinkedAccount = z.infer<typeof linkedAccount>;

export const platformAccounts = z.object({
  platform,
  limit: z.number().int().positive(),
  used: z.number().int().nonnegative(),
  accounts: z.array(linkedAccount),
  openClaims: z.array(claim),
});
export type PlatformAccounts = z.infer<typeof platformAccounts>;

export const linkedAccountsResponse = z.object({ platforms: z.array(platformAccounts) });
export type LinkedAccountsResponse = z.infer<typeof linkedAccountsResponse>;

export const telegramLink = z.object({ url: z.url(), expiresAt: isoTime });
export type TelegramLink = z.infer<typeof telegramLink>;

export const telegramLinkResponse = z.object({ link: telegramLink.nullable() });
export type TelegramLinkResponse = z.infer<typeof telegramLinkResponse>;
