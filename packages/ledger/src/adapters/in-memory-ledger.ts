import { accountKey, isTracked, type AccountRef } from '../domain/account.ts';
import { isBalanced, type EntryRequest } from '../domain/entry.ts';
import { money, type Currency } from '../domain/money.ts';
import type { Ledger, StatementLine } from '../ports/ledger.ts';

interface StoredAccount {
  readonly tracked: boolean;
  balance: bigint;
}

export interface InMemoryLedger extends Ledger {
  readonly totalOfAllAccounts: () => bigint;
}

export const inMemoryLedger = (now: () => number): InMemoryLedger => {
  const accounts = new Map<string, StoredAccount>();
  const entries = new Map<string, string>();
  const lines = new Map<string, StatementLine[]>();
  let sequence = 0;

  const ensure = (ref: AccountRef): StoredAccount => {
    const key = accountKey(ref);
    const present = accounts.get(key);
    if (present !== undefined) return present;
    const created = { tracked: isTracked(ref), balance: 0n };
    accounts.set(key, created);
    return created;
  };

  const next = (): string => String((sequence += 1)).padStart(12, '0');

  return {
    ensureAccount: (account) => {
      ensure(account);
      return Promise.resolve();
    },
    postEntry: (request: EntryRequest) => {
      const replay = entries.get(request.idempotencyKey);
      if (replay !== undefined) {
        return Promise.resolve({ ok: true, value: { id: replay, replayed: true } });
      }
      if (!isBalanced(request.postings)) {
        return Promise.resolve({ ok: false, error: { kind: 'unbalanced' } });
      }
      const touched = request.postings.map((posting) => ({
        key: accountKey(posting.account),
        account: ensure(posting.account),
        minor: posting.minor,
      }));
      const overdrawn = touched.some(
        (leg) =>
          leg.account.tracked &&
          leg.account.balance +
            touched
              .filter((other) => other.key === leg.key)
              .reduce((sum, other) => sum + other.minor, 0n) <
            0n,
      );
      if (overdrawn) {
        return Promise.resolve({ ok: false, error: { kind: 'insufficient_funds' } });
      }
      const postedAt = now();
      const id = next();
      for (const leg of touched) {
        leg.account.balance += leg.minor;
        lines.set(leg.key, [
          ...(lines.get(leg.key) ?? []),
          { id: next(), entryId: id, kind: request.kind, minor: leg.minor, postedAt },
        ]);
      }
      entries.set(request.idempotencyKey, id);
      return Promise.resolve({ ok: true, value: { id, replayed: false } });
    },
    balanceOf: (account, currency: Currency) =>
      Promise.resolve(money(accounts.get(accountKey(account))?.balance ?? 0n, currency)),
    statementOf: (account, limit, before) =>
      Promise.resolve(
        [...(lines.get(accountKey(account)) ?? [])]
          .reverse()
          .filter((line) => before === undefined || line.id < before)
          .slice(0, limit),
      ),
    totalOfAllAccounts: () => [...accounts.values()].reduce((sum, a) => sum + a.balance, 0n),
  };
};
