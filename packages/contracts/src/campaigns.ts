import { z } from 'zod';
import { accountInput } from './claims.ts';
import { cursorPage, minorAmount, moneyJson, pageOf } from './money.ts';
import { wallet } from './wallet.ts';
import {
  campaignState,
  holdState,
  isoTime,
  platform,
  resolutionReason,
  targetKind,
} from './vocabulary.ts';

export const commentRules = z.object({
  minLength: z.number().int().min(1).max(500).optional(),
  bannedPhrases: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
});
export type CommentRules = z.infer<typeof commentRules>;

const slots = z.number().int().min(1).max(100_000);

const contentUrl = z.string().trim().min(1).max(500);

export const targetInput = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('follow'),
    account: accountInput,
    slots,
    rewardMinor: minorAmount.optional(),
  }),
  z.object({
    kind: z.literal('like'),
    url: contentUrl,
    slots,
    rewardMinor: minorAmount.optional(),
  }),
  z.object({
    kind: z.literal('comment'),
    url: contentUrl,
    slots,
    rewardMinor: minorAmount.optional(),
    rules: commentRules.optional(),
  }),
]);
export type TargetInput = z.infer<typeof targetInput>;

export const campaignRequest = z.object({
  platform,
  title: z.string().trim().min(1).max(120),
  endsAt: isoTime.optional(),
  targets: z.array(targetInput).min(1).max(20),
});
export type CampaignRequest = z.infer<typeof campaignRequest>;

export const targetProgress = z.object({
  open: z.number().int().nonnegative(),
  reserved: z.number().int().nonnegative(),
  held: z.number().int().nonnegative(),
  released: z.number().int().nonnegative(),
  reversed: z.number().int().nonnegative(),
});
export type TargetProgress = z.infer<typeof targetProgress>;

export const campaignTarget = z.object({
  id: z.uuid(),
  kind: targetKind,
  account: z.string().optional(),
  contentUrl: z.string().optional(),
  slotsTotal: z.number().int().nonnegative(),
  reward: moneyJson,
  fee: moneyJson,
  progress: targetProgress,
});
export type CampaignTarget = z.infer<typeof campaignTarget>;

export const campaign = z.object({
  id: z.uuid(),
  platform,
  title: z.string(),
  state: campaignState,
  budget: moneyJson,
  fundedAt: isoTime.optional(),
  endsAt: isoTime.optional(),
  targets: z.array(campaignTarget),
  createdAt: isoTime,
});
export type Campaign = z.infer<typeof campaign>;

export const pricingResponse = z.object({
  feeRateBps: z.number().int().min(0).max(10_000),
  feeMin: moneyJson,
  rewardMin: z.object({ follow: moneyJson, like: moneyJson, comment: moneyJson }),
});
export type PricingResponse = z.infer<typeof pricingResponse>;

export const campaignIdParam = z.uuid();

export const campaignResponse = z.object({ campaign });
export type CampaignResponse = z.infer<typeof campaignResponse>;

export const campaignListQuery = cursorPage.extend({ state: campaignState.optional() });
export type CampaignListQuery = z.infer<typeof campaignListQuery>;

export const campaignPage = pageOf(campaign);
export type CampaignPage = z.infer<typeof campaignPage>;

export const fundCampaignResponse = z.object({ campaign, wallet });
export type FundCampaignResponse = z.infer<typeof fundCampaignResponse>;

export const cancelCampaignResponse = z.object({ campaign, refunded: moneyJson });
export type CancelCampaignResponse = z.infer<typeof cancelCampaignResponse>;

export const holdSummary = z.object({
  id: z.uuid(),
  targetId: z.uuid(),
  state: holdState,
  reward: moneyJson,
  startsAt: isoTime,
  endsAt: isoTime,
  resolutionReason: resolutionReason.optional(),
});
export type HoldSummary = z.infer<typeof holdSummary>;

export const holdListQuery = cursorPage.extend({ state: holdState.optional() });
export type HoldListQuery = z.infer<typeof holdListQuery>;

export const holdPage = pageOf(holdSummary);
export type HoldPage = z.infer<typeof holdPage>;

export const holdIdParam = z.uuid();

export const advertiserRejectionReason = z.enum(['spam', 'off_topic', 'offensive', 'duplicate']);
export type AdvertiserRejectionReason = z.infer<typeof advertiserRejectionReason>;

export const rejectHoldRequest = z.object({ reason: advertiserRejectionReason });
export type RejectHoldRequest = z.infer<typeof rejectHoldRequest>;

export const holdResponse = z.object({ hold: holdSummary });
export type HoldResponse = z.infer<typeof holdResponse>;

export const analyticsDay = z.object({
  day: z.iso.date(),
  delivered: z.number().int().nonnegative(),
  released: z.number().int().nonnegative(),
  reversed: z.number().int().nonnegative(),
});
export type AnalyticsDay = z.infer<typeof analyticsDay>;

export const campaignAnalytics = z.object({
  delivered: z.number().int().nonnegative(),
  holding: z.number().int().nonnegative(),
  released: z.number().int().nonnegative(),
  reversed: z.number().int().nonnegative(),
  spent: moneyJson,
  refunded: moneyJson,
  days: z.array(analyticsDay),
});
export type CampaignAnalytics = z.infer<typeof campaignAnalytics>;

export const campaignAnalyticsResponse = z.object({ analytics: campaignAnalytics });
export type CampaignAnalyticsResponse = z.infer<typeof campaignAnalyticsResponse>;
