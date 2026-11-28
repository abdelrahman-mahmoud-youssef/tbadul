import { z } from 'zod';
import { minorAmount, moneyJson, pageOf } from './money.ts';
import { isoTime } from './vocabulary.ts';

export const signedMinorAmount = z.string().regex(/^-?\d{1,18}$/);

export const wallet = z.object({
  available: moneyJson,
  pending: moneyJson,
  committed: moneyJson,
  frozen: z.boolean(),
});
export type Wallet = z.infer<typeof wallet>;

export const walletResponse = z.object({ wallet });
export type WalletResponse = z.infer<typeof walletResponse>;

export const statementLine = z.object({
  id: z.uuid(),
  kind: z.string(),
  amountMinor: signedMinorAmount,
  currency: moneyJson.shape.currency,
  postedAt: isoTime,
});
export type StatementLine = z.infer<typeof statementLine>;

export const statementPage = pageOf(statementLine);
export type StatementPage = z.infer<typeof statementPage>;

export const topUpRequest = z.object({ amountMinor: minorAmount });
export type TopUpRequest = z.infer<typeof topUpRequest>;

export const topUpResponse = z.object({ checkoutUrl: z.url() });
export type TopUpResponse = z.infer<typeof topUpResponse>;

export const payoutState = z.enum(['requested', 'settled', 'failed']);
export type PayoutState = z.infer<typeof payoutState>;

export const payoutRequest = z.object({
  amountMinor: minorAmount,
  channel: z.string().trim().min(1).max(40),
  destination: z.string().trim().min(1).max(200),
});
export type PayoutRequest = z.infer<typeof payoutRequest>;

export const payout = z.object({
  id: z.uuid(),
  amount: moneyJson,
  state: payoutState,
  createdAt: isoTime,
});
export type Payout = z.infer<typeof payout>;

export const payoutResponse = z.object({ payout });
export type PayoutResponse = z.infer<typeof payoutResponse>;

export const payoutPage = pageOf(payout);
export type PayoutPage = z.infer<typeof payoutPage>;
