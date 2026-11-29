import type { AccountRef } from '../domain/account.ts';
import type { EntryRequest } from '../domain/entry.ts';
import type { Currency, Money } from '../domain/money.ts';

export interface PostedEntry {
  readonly id: string;
  readonly replayed: boolean;
}

export interface StatementLine {
  readonly id: string;
  readonly entryId: string;
  readonly kind: string;
  readonly minor: bigint;
  readonly postedAt: number;
}

export type LedgerError = { readonly kind: 'insufficient_funds' } | { readonly kind: 'unbalanced' };

export type LedgerResult<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: LedgerError };

export interface Ledger {
  ensureAccount(account: AccountRef, currency: Currency): Promise<void>;
  postEntry(entry: EntryRequest): Promise<LedgerResult<PostedEntry>>;
  balanceOf(account: AccountRef, currency: Currency): Promise<Money>;
  statementOf(
    account: AccountRef,
    limit: number,
    before?: string,
  ): Promise<readonly StatementLine[]>;
}
