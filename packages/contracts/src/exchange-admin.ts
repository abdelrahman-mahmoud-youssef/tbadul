import { z } from 'zod';
import { campaign, campaignListQuery } from './campaigns.ts';
import { cursorPage, pageOf } from './money.ts';
import { payout, payoutState, signedMinorAmount, wallet, walletKind } from './wallet.ts';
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
  wallet: walletKind.default('campaign'),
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

export const invariantRun = z.object({
  at: isoTime,
  ok: z.boolean(),
  checks: z.array(z.object({ id: z.string(), violations: z.number().int().nonnegative() })),
});
export type InvariantRun = z.infer<typeof invariantRun>;

export const reconcileResponse = z.object({ invariantRun });
export type ReconcileResponse = z.infer<typeof reconcileResponse>;

export const opsResponse = z.object({
  queueDepth: z.number().int().nonnegative(),
  rechecks: z.record(z.string(), z.number().int().nonnegative()),
  budgets: z.array(budgetUse),
  invariantRun: invariantRun.optional(),
  advertiserRejectionShare: z.number().min(0).max(1).optional(),
});
export type OpsResponse = z.infer<typeof opsResponse>;

export const adminUserParam = z.uuid();

export const payoutIdParam = z.uuid();

export const adminPayoutQuery = cursorPage.extend({ state: payoutState.optional() });
export type AdminPayoutQuery = z.infer<typeof adminPayoutQuery>;

export const adminPayoutRow = payout.extend({ userId: z.uuid(), firstWithdrawal: z.boolean() });
export type AdminPayoutRow = z.infer<typeof adminPayoutRow>;

export const adminPayoutPage = pageOf(adminPayoutRow);
export type AdminPayoutPage = z.infer<typeof adminPayoutPage>;

export const adminPayout = adminPayoutRow.extend({
  userEmail: z.email(),
  reference: z.string().optional(),
});
export type AdminPayout = z.infer<typeof adminPayout>;

export const adminPayoutResponse = z.object({ payout: adminPayout });
export type AdminPayoutResponse = z.infer<typeof adminPayoutResponse>;

export const payoutSettleRequest = z.object({ reference: z.string().trim().min(1).max(100) });
export type PayoutSettleRequest = z.infer<typeof payoutSettleRequest>;

export const payoutFailRequest = reasonRequest;
export type PayoutFailRequest = ReasonRequest;

export const adminUserQuery = z.object({ email: z.email() });
export type AdminUserQuery = z.infer<typeof adminUserQuery>;

export const adminUser = z.object({ id: z.uuid(), email: z.email(), name: z.string() });
export type AdminUser = z.infer<typeof adminUser>;

export const adminUserSearchQuery = z.object({ q: z.string().trim().min(2).max(100) });
export type AdminUserSearchQuery = z.infer<typeof adminUserSearchQuery>;

export const adminUserSearch = z.object({ items: z.array(adminUser) });
export type AdminUserSearch = z.infer<typeof adminUserSearch>;

export const adminUserResponse = z.object({ user: adminUser });
export type AdminUserResponse = z.infer<typeof adminUserResponse>;
