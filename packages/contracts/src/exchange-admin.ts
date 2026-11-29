import { z } from 'zod';
import { campaign, campaignListQuery } from './campaigns.ts';
import { pageOf } from './money.ts';
import { signedMinorAmount, wallet } from './wallet.ts';
import { costUnit, isoTime, sourceName, strikeReason } from './vocabulary.ts';

const reason = z.string().trim().min(1).max(500);

export const adminCampaign = z.object({ campaign, advertiserUserId: z.string() });
export type AdminCampaign = z.infer<typeof adminCampaign>;

export const adminCampaignQuery = campaignListQuery;
export type AdminCampaignQuery = z.infer<typeof adminCampaignQuery>;

export const adminCampaignPage = pageOf(adminCampaign);
export type AdminCampaignPage = z.infer<typeof adminCampaignPage>;

export const reasonRequest = z.object({ reason });
export type ReasonRequest = z.infer<typeof reasonRequest>;

export const adminCampaignResponse = z.object({ campaign });
export type AdminCampaignResponse = z.infer<typeof adminCampaignResponse>;

export const strike = z.object({ id: z.uuid(), reason: strikeReason, createdAt: isoTime });
export type Strike = z.infer<typeof strike>;

export const freeze = z.object({ id: z.uuid(), reason, createdAt: isoTime });
export type Freeze = z.infer<typeof freeze>;

export const userExchangeSummary = z.object({
  strikes: z.array(strike),
  freeze: freeze.optional(),
  wallet,
});
export type UserExchangeSummary = z.infer<typeof userExchangeSummary>;

export const adjustmentRequest = z.object({
  reference: z.uuid(),
  userId: z.uuid(),
  amountMinor: signedMinorAmount,
  memo: reason,
});
export type AdjustmentRequest = z.infer<typeof adjustmentRequest>;

export const adjustmentResponse = z.object({ entryId: z.uuid() });
export type AdjustmentResponse = z.infer<typeof adjustmentResponse>;

export const budgetUse = z.object({
  source: sourceName,
  unit: costUnit,
  used: z.number().nonnegative(),
  daily: z.number().positive().optional(),
});
export type BudgetUse = z.infer<typeof budgetUse>;

export const opsResponse = z.object({
  queueDepth: z.number().int().nonnegative(),
  rechecks: z.record(z.string(), z.number().int().nonnegative()),
  budgets: z.array(budgetUse),
  invariantRun: z.object({ at: isoTime, ok: z.boolean() }).optional(),
  advertiserRejectionShare: z.number().min(0).max(1).optional(),
});
export type OpsResponse = z.infer<typeof opsResponse>;

export const adminUserParam = z.uuid();

export const adminUserQuery = z.object({ email: z.email() });
export type AdminUserQuery = z.infer<typeof adminUserQuery>;

export const adminUser = z.object({ id: z.uuid(), email: z.email(), name: z.string() });
export type AdminUser = z.infer<typeof adminUser>;

export const adminUserResponse = z.object({ user: adminUser });
export type AdminUserResponse = z.infer<typeof adminUserResponse>;
