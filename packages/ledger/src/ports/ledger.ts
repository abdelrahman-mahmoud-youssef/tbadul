import type { Currency, Money } from '../domain/money.ts';

export interface Posting {
  readonly account: string;
  readonly minor: bigint;
}

export interface EntryRequest {
  readonly idempotencyKey: string;
  readonly kind: string;
  readonly currency: Currency;
  readonly postings: readonly Posting[];
}

export interface PostedEntry {
  readonly id: string;
  readonly postedAt: number;
  readonly replayed: boolean;
}

export interface StatementLine {
  readonly entryId: string;
  readonly kind: string;
  readonly minor: bigint;
  readonly postedAt: number;
}

export type LedgerError =
  | { readonly kind: 'insufficient_funds'; readonly required: bigint; readonly available: bigint }
  | { readonly kind: 'unbalanced' }
  | { readonly kind: 'unknown_account'; readonly account: string };

export type LedgerResult<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: LedgerError };

export interface Ledger {
  ensureAccount(account: string, currency: Currency): Promise<void>;
  postEntry(entry: EntryRequest): Promise<LedgerResult<PostedEntry>>;
  balanceOf(account: string): Promise<Money>;
  statementOf(account: string, limit: number, before?: number): Promise<readonly StatementLine[]>;
}
