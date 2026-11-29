import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { DatabaseError } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, type Database, type DatabaseClient } from './client.ts';
import { auth_users, ledgerAccounts, ledgerEntries, ledgerPostings } from './schema/index.ts';
import { providedDatabaseUrl } from './testing/index.ts';

const databaseUrl = providedDatabaseUrl();

const failure = async (query: PromiseLike<unknown>): Promise<DatabaseError> => {
  const error: unknown = await query.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  if (error instanceof Error && error.cause instanceof DatabaseError) return error.cause;
  if (error instanceof DatabaseError) return error;
  throw new Error('expected the database to refuse the query');
};

interface Leg {
  readonly account: string;
  readonly amount: bigint;
  readonly currency?: string;
}

describe.skipIf(databaseUrl === null)('the ledger tables', () => {
  let client: DatabaseClient;
  let db: Database;

  beforeAll(() => {
    client = createDatabase(databaseUrl ?? '');
    db = client.db;
  });

  afterAll(async () => {
    await client.close();
  });

  const accountRow = async (values: typeof ledgerAccounts.$inferInsert): Promise<string> => {
    const [row] = await db.insert(ledgerAccounts).values(values).returning();
    if (row === undefined) throw new Error('account not stored');
    return row.id;
  };

  const user = async (): Promise<string> => {
    const [row] = await db
      .insert(auth_users)
      .values({ name: 'user', email: `${randomUUID()}@example.test`, updatedAt: new Date() })
      .returning();
    if (row === undefined) throw new Error('user not stored');
    return row.id;
  };

  const wallet = async (): Promise<string> =>
    accountRow({ kind: 'user_wallet', ownerUserId: await user(), currency: 'EGP', tracked: true });

  const clearing = (): Promise<string> =>
    accountRow({
      kind: 'provider_clearing',
      provider: randomUUID(),
      currency: 'EGP',
      tracked: false,
    });

  const post = (legs: readonly Leg[], key: string = randomUUID()) =>
    db.transaction(async (tx) => {
      const [entry] = await tx
        .insert(ledgerEntries)
        .values({ idempotencyKey: key, kind: 'test', refType: 'test', refId: key, currency: 'EGP' })
        .returning();
      if (entry === undefined) throw new Error('entry not stored');
      const ordered = [...legs].sort((a, b) => a.account.localeCompare(b.account));
      for (const leg of ordered) {
        await tx.insert(ledgerPostings).values({
          entryId: entry.id,
          accountId: leg.account,
          currency: sql`${leg.currency ?? 'EGP'}`,
          amount: leg.amount,
        });
      }
      return entry.id;
    });

  const balanceOf = async (account: string): Promise<bigint> => {
    const [row] = await db.select().from(ledgerAccounts).where(eq(ledgerAccounts.id, account));
    if (row === undefined) throw new Error('account missing');
    return row.balance;
  };

  const fund = async (target: string, amount: bigint) => {
    const source = await clearing();
    await post([
      { account: target, amount },
      { account: source, amount: -amount },
    ]);
  };

  it('moves a tracked balance by each posting of a balanced entry', async () => {
    const target = await wallet();
    await fund(target, 1000n);

    expect(await balanceOf(target)).toBe(1000n);
  });

  it('refuses at commit an entry that does not sum to zero', async () => {
    const target = await wallet();
    const source = await clearing();

    const refused = await failure(
      post([
        { account: target, amount: 500n },
        { account: source, amount: -400n },
      ]),
    );

    expect(refused.message).toContain('does not sum to zero');
    expect(await balanceOf(target)).toBe(0n);
  });

  it('refuses a debit that would take a tracked account below zero', async () => {
    const target = await wallet();
    await fund(target, 100n);
    const sink = await clearing();

    const refused = await failure(
      post([
        { account: target, amount: -101n },
        { account: sink, amount: 101n },
      ]),
    );

    expect(refused.constraint).toBe('ledger_accounts_balance_nonnegative');
    expect(await balanceOf(target)).toBe(100n);
  });

  it('refuses a second entry under the same idempotency key', async () => {
    const target = await wallet();
    const source = await clearing();
    const key = randomUUID();
    await post(
      [
        { account: target, amount: 10n },
        { account: source, amount: -10n },
      ],
      key,
    );

    const refused = await failure(
      post(
        [
          { account: target, amount: 10n },
          { account: source, amount: -10n },
        ],
        key,
      ),
    );

    expect(refused.constraint).toBe('ledger_entries_idempotency_key_unique');
    expect(await balanceOf(target)).toBe(10n);
  });

  it('refuses a posting in a currency the account does not hold', async () => {
    const target = await wallet();
    const source = await clearing();

    const refused = await failure(
      post([
        { account: target, amount: 10n, currency: 'USD' },
        { account: source, amount: -10n, currency: 'USD' },
      ]),
    );

    expect(refused.constraint).toBeDefined();
  });

  it('refuses a posting of zero', async () => {
    const target = await wallet();
    const source = await clearing();

    const refused = await failure(
      post([
        { account: target, amount: 0n },
        { account: source, amount: 0n },
      ]),
    );

    expect(refused.constraint).toBe('ledger_postings_amount_nonzero');
  });

  it.each(['ledger_entries', 'ledger_postings'])('keeps %s append-only', async (table) => {
    const target = await wallet();
    await fund(target, 5n);

    const updated = await failure(
      db.execute(sql`update ${sql.identifier(table)} set created_at = now()`),
    );
    const deleted = await failure(db.execute(sql`delete from ${sql.identifier(table)}`));

    expect(updated.message).toContain('append-only');
    expect(deleted.message).toContain('append-only');
  });

  it('refuses an account whose owner columns do not match its kind', async () => {
    const refused = await failure(
      accountRow({ kind: 'user_wallet', currency: 'EGP', tracked: true }),
    );

    expect(refused.constraint).toBe('ledger_accounts_owner_matches_kind');
  });

  it('refuses a second wallet for one user', async () => {
    const owner = await user();
    await accountRow({ kind: 'user_wallet', ownerUserId: owner, currency: 'EGP', tracked: true });

    const refused = await failure(
      accountRow({ kind: 'user_wallet', ownerUserId: owner, currency: 'EGP', tracked: true }),
    );

    expect(refused.constraint).toBe('ledger_accounts_user_kind_unique');
  });

  it('never lets 50 concurrent debits take a wallet below zero', async () => {
    const target = await wallet();
    await fund(target, 1000n);
    const sink = await clearing();

    const results = await Promise.allSettled(
      Array.from({ length: 50 }, () =>
        post([
          { account: target, amount: -30n },
          { account: sink, amount: 30n },
        ]),
      ),
    );

    const committed = results.filter((result) => result.status === 'fulfilled').length;
    expect(committed).toBe(33);
    expect(await balanceOf(target)).toBe(1000n - 30n * 33n);
  });
});
