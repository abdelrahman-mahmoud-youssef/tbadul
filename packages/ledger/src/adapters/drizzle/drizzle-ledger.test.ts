import { randomUUID } from 'node:crypto';
import {
  auth_users,
  createDatabase,
  type Database,
  type DatabaseClient,
} from '@engagement-exchange/db';
import { providedDatabaseUrl } from '@engagement-exchange/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AccountRef } from '../../domain/account.ts';
import type { EntryRequest } from '../../domain/entry.ts';
import { drizzleLedger } from './drizzle-ledger.ts';

const databaseUrl = providedDatabaseUrl();

const manual: AccountRef = { kind: 'provider_clearing', provider: 'manual' };

const transfer = (
  from: AccountRef,
  to: AccountRef,
  minor: bigint,
  key = randomUUID(),
): EntryRequest => ({
  idempotencyKey: key,
  kind: 'test',
  ref: { type: 'test', id: key },
  currency: 'EGP',
  postings: [
    { account: from, minor: -minor },
    { account: to, minor },
  ],
});

describe.skipIf(databaseUrl === null)('drizzleLedger', () => {
  let client: DatabaseClient;
  let db: Database;
  let ledger: ReturnType<typeof drizzleLedger>;

  beforeAll(() => {
    client = createDatabase(databaseUrl ?? '');
    db = client.db;
    ledger = drizzleLedger(db);
  });

  afterAll(async () => {
    await client.close();
  });

  const wallet = async (funds = 0n): Promise<AccountRef> => {
    const [user] = await db
      .insert(auth_users)
      .values({ name: 'user', email: `${randomUUID()}@example.test`, updatedAt: new Date() })
      .returning({ id: auth_users.id });
    const ref: AccountRef = { kind: 'user_wallet', userId: user?.id ?? '' };
    await ledger.ensureAccount(ref, 'EGP');
    if (funds > 0n) await ledger.postEntry(transfer(manual, ref, funds));
    return ref;
  };

  it('posts an entry and reads the balance and the statement back', async () => {
    const target = await wallet();

    const posted = await ledger.postEntry(transfer(manual, target, 700n));

    expect(posted).toMatchObject({ ok: true, value: { replayed: false } });
    expect((await ledger.balanceOf(target, 'EGP')).minor).toBe(700n);
    expect(await ledger.statementOf(target, 10)).toMatchObject([{ minor: 700n, kind: 'test' }]);
  });

  it('answers the sum of postings for an untracked account', async () => {
    await wallet(5n);

    const clearing = await ledger.balanceOf(manual, 'EGP');

    expect(clearing.minor < 0n).toBe(true);
  });

  it('posts once when the same key is retried 20 times at once', async () => {
    const target = await wallet();
    const request = transfer(manual, target, 10n);

    const results = await Promise.all(Array.from({ length: 20 }, () => ledger.postEntry(request)));

    expect(results.filter((r) => r.ok && !r.value.replayed)).toHaveLength(1);
    expect(results.filter((r) => r.ok && r.value.replayed)).toHaveLength(19);
    expect((await ledger.balanceOf(target, 'EGP')).minor).toBe(10n);
  });

  it('answers insufficient funds and leaves the balance whole', async () => {
    const target = await wallet(100n);
    const sink = await wallet();

    const refused = await ledger.postEntry(transfer(target, sink, 101n));

    expect(refused).toEqual({ ok: false, error: { kind: 'insufficient_funds' } });
    expect((await ledger.balanceOf(target, 'EGP')).minor).toBe(100n);
  });

  it('never overdraws a wallet under 50 parallel debits', async () => {
    const target = await wallet(1000n);
    const sink = await wallet();

    const results = await Promise.all(
      Array.from({ length: 50 }, () => ledger.postEntry(transfer(target, sink, 30n))),
    );

    expect(results.filter((r) => r.ok)).toHaveLength(33);
    expect((await ledger.balanceOf(target, 'EGP')).minor).toBe(10n);
    expect((await ledger.balanceOf(sink, 'EGP')).minor).toBe(990n);
  });

  it('settles opposite transfers between two accounts without a deadlock', async () => {
    const left = await wallet(5000n);
    const right = await wallet(5000n);

    const results = await Promise.all(
      Array.from({ length: 40 }, (_, index) =>
        index % 2 === 0
          ? ledger.postEntry(transfer(left, right, 10n))
          : ledger.postEntry(transfer(right, left, 10n)),
      ),
    );

    expect(results.every((r) => r.ok)).toBe(true);
    expect((await ledger.balanceOf(left, 'EGP')).minor).toBe(5000n);
  });

  it('rolls the entry back with the surrounding transaction', async () => {
    const target = await wallet();
    const key = randomUUID();

    await db
      .transaction(async (tx) => {
        await drizzleLedger(tx).postEntry(transfer(manual, target, 9n, key));
        throw new Error('abort after the ledger write');
      })
      .catch(() => undefined);

    expect((await ledger.balanceOf(target, 'EGP')).minor).toBe(0n);
    expect(await ledger.postEntry(transfer(manual, target, 9n, key))).toMatchObject({
      ok: true,
      value: { replayed: false },
    });
  });

  it('keeps one platform revenue account under concurrent creation', async () => {
    await Promise.all(
      Array.from({ length: 3 }, () => ledger.ensureAccount({ kind: 'platform_revenue' }, 'EGP')),
    );

    await expect(ledger.balanceOf({ kind: 'platform_revenue' }, 'EGP')).resolves.toMatchObject({
      currency: 'EGP',
    });
  });
});
