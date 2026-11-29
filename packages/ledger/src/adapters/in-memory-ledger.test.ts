import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { AccountRef } from '../domain/account.ts';
import { inMemoryLedger } from './in-memory-ledger.ts';

const accounts: readonly AccountRef[] = [
  { kind: 'user_wallet', userId: 'a' },
  { kind: 'user_wallet', userId: 'b' },
  { kind: 'user_pending', userId: 'a' },
  { kind: 'campaign_escrow', campaignId: 'c' },
  { kind: 'platform_revenue' },
  { kind: 'provider_clearing', provider: 'manual' },
];

const transfer = fc.record({
  from: fc.nat(accounts.length - 1),
  to: fc.nat(accounts.length - 1),
  minor: fc.bigInt({ min: 1n, max: 10_000n }),
});

const entry = (key: string, from: AccountRef, to: AccountRef, minor: bigint) => ({
  idempotencyKey: key,
  kind: 'test',
  ref: { type: 'test', id: key },
  currency: 'EGP' as const,
  postings: [
    { account: from, minor: -minor },
    { account: to, minor },
  ],
});

const at = (index: number): AccountRef => {
  const found = accounts[index];
  if (found === undefined) throw new Error('no such account');
  return found;
};

describe('inMemoryLedger', () => {
  it('keeps every entry at zero and no tracked account below zero for any sequence', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(transfer, { maxLength: 60 }), async (transfers) => {
        const ledger = inMemoryLedger(() => 0);
        await ledger.postEntry(entry('seed', at(5), at(0), 50_000n));
        for (const [index, step] of transfers.entries()) {
          if (step.from === step.to) continue;
          await ledger.postEntry(
            entry(`t${String(index)}`, at(step.from), at(step.to), step.minor),
          );
        }

        expect(ledger.totalOfAllAccounts()).toBe(0n);
        for (const account of accounts.slice(0, 4)) {
          expect((await ledger.balanceOf(account, 'EGP')).minor >= 0n).toBe(true);
        }
      }),
    );
  });

  it('posts a retried key once and returns the stored entry', async () => {
    const ledger = inMemoryLedger(() => 0);
    const request = entry('k', at(5), at(0), 100n);

    const first = await ledger.postEntry(request);
    const second = await ledger.postEntry(request);

    expect(first).toMatchObject({ ok: true, value: { replayed: false } });
    expect(second).toMatchObject({ ok: true, value: { replayed: true } });
    expect((await ledger.balanceOf(at(0), 'EGP')).minor).toBe(100n);
  });

  it('refuses an entry that does not sum to zero and one that overdraws', async () => {
    const ledger = inMemoryLedger(() => 0);

    const unbalanced = await ledger.postEntry({
      ...entry('u', at(5), at(0), 100n),
      postings: [
        { account: at(5), minor: -90n },
        { account: at(0), minor: 100n },
      ],
    });
    const overdrawn = await ledger.postEntry(entry('o', at(0), at(1), 1n));

    expect(unbalanced).toEqual({ ok: false, error: { kind: 'unbalanced' } });
    expect(overdrawn).toEqual({ ok: false, error: { kind: 'insufficient_funds' } });
  });

  it('leaves every balance unchanged when one leg of an entry would overdraw', async () => {
    const ledger = inMemoryLedger(() => 0);
    await ledger.postEntry(entry('seed', at(5), at(0), 100n));

    await ledger.postEntry({
      ...entry('x', at(0), at(1), 50n),
      postings: [
        { account: at(0), minor: -50n },
        { account: at(1), minor: 150n },
        { account: at(2), minor: -100n },
      ],
    });

    expect((await ledger.balanceOf(at(0), 'EGP')).minor).toBe(100n);
    expect((await ledger.balanceOf(at(1), 'EGP')).minor).toBe(0n);
  });

  it('lists a statement newest first and pages by cursor', async () => {
    const ledger = inMemoryLedger(() => 0);
    for (const key of ['1', '2', '3']) {
      await ledger.postEntry(entry(key, at(5), at(0), 10n));
    }

    const page = await ledger.statementOf(at(0), 2);
    const rest = await ledger.statementOf(at(0), 2, page[1]?.id);

    expect(page).toHaveLength(2);
    expect(rest).toHaveLength(1);
  });
});
