import { z } from 'zod';
import { cursorPage, minorAmount, moneyJson, pageOf } from './money.ts';
import { isoTime } from './vocabulary.ts';

export const signedMinorAmount = z.string().regex(/^-?\d{1,18}$/);

export const walletKind = z.enum(['campaign', 'earnings']);
export type WalletKind = z.infer<typeof walletKind>;

export const wallet = z.object({
  campaign: moneyJson,
  earnings: moneyJson,
  pending: moneyJson,
  committed: moneyJson,
  frozen: z.boolean(),
});
export type Wallet = z.infer<typeof wallet>;

export const walletResponse = z.object({ wallet });
export type WalletResponse = z.infer<typeof walletResponse>;

export const statementQuery = cursorPage.extend({ wallet: walletKind.default('campaign') });
export type StatementQuery = z.infer<typeof statementQuery>;

export const transferRequest = z.object({
  amountMinor: minorAmount.refine((digits) => BigInt(digits) > 0n),
  key: z.uuid(),
});
export type TransferRequest = z.infer<typeof transferRequest>;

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

export const payoutChannel = z.enum([
  'vodafone_cash',
  'etisalat_cash',
  'orange_cash',
  'bank_wallet',
  'bank_account',
]);
export type PayoutChannel = z.infer<typeof payoutChannel>;

export const payoutRequest = z.object({
  amountMinor: minorAmount,
  channel: payoutChannel,
  destination: z
    .string()
    .trim()
    .min(6)
    .max(40)
    .regex(/^[\p{L}\p{N} -]+$/u),
});
export type PayoutRequest = z.infer<typeof payoutRequest>;

export const payout = z.object({
  id: z.uuid(),
  amount: moneyJson,
  state: payoutState,
  channel: payoutChannel,
  destination: z.string(),
  createdAt: isoTime,
  decidedAt: isoTime.optional(),
  failureReason: z.string().optional(),
});
export type Payout = z.infer<typeof payout>;

export const payoutResponse = z.object({ payout });
export type PayoutResponse = z.infer<typeof payoutResponse>;

export const payoutPage = pageOf(payout);
export type PayoutPage = z.infer<typeof payoutPage>;
