import type { AccountRef } from './account.ts';
import type { Currency } from './money.ts';

export interface Posting {
  readonly account: AccountRef;
  readonly minor: bigint;
}

export interface EntryRequest {
  readonly idempotencyKey: string;
  readonly kind: string;
  readonly ref: { readonly type: string; readonly id: string };
  readonly currency: Currency;
  readonly postings: readonly Posting[];
  readonly actorUserId?: string;
  readonly memo?: Readonly<Record<string, unknown>>;
}

export const isBalanced = (postings: readonly Posting[]): boolean =>
  postings.length >= 2 &&
  postings.every((posting) => posting.minor !== 0n) &&
  postings.reduce((sum, posting) => sum + posting.minor, 0n) === 0n;
