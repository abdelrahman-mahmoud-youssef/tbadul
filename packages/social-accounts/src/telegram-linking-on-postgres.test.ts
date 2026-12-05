import { randomInt } from 'node:crypto';
import { createDatabase, type Database, type DatabaseClient } from '@engagement-exchange/db';
import { providedDatabaseUrl } from '@engagement-exchange/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { drizzleClaimRepository } from './adapters/drizzle/drizzle-claim-repository.ts';
import { drizzleTelegramLinks } from './adapters/drizzle/drizzle-telegram-links.ts';
import { randomCodes } from './adapters/random-codes.ts';
import { uuidIds } from './adapters/uuid-ids.ts';
import { createTelegramLinking } from './create-social-accounts.ts';
import type { UserId } from './domain/ids.ts';
import { insertUser } from './testing/database.ts';

const databaseUrl = providedDatabaseUrl();
const dayMs = 86_400_000;

describe.skipIf(databaseUrl === null)('Telegram linking on PostgreSQL', () => {
  let client: DatabaseClient;
  let db: Database;
  let now = Date.UTC(2026, 11, 6);
  let updateId = 1_000;

  beforeAll(() => {
    client = createDatabase(databaseUrl ?? '');
    db = client.db;
  });

  afterAll(async () => {
    await client.close();
  });

  const linking = (maxAccountsPerPlatform = 5) =>
    createTelegramLinking(
      { eligibility: {}, cooldown: {}, maxAccountsPerPlatform },
      {
        links: drizzleTelegramLinks(db),
        repository: drizzleClaimRepository(db),
        codes: randomCodes,
        ids: uuidIds,
        clock: { now: () => now },
      },
    );

  const telegramId = () => String(randomInt(100_000_000, 999_999_999));

  const codeFor = async (user: UserId) => {
    const started = await linking().startLink(user);
    if (!started.ok) throw new Error(started.error.kind);
    return started.value.code;
  };

  const start = (code: string, telegramUserId: string, username?: string) => ({
    updateId: (updateId += 1),
    code,
    telegramUserId,
    ...(username !== undefined && { username }),
  });

  it('issues one deep-link code per user that expires with the claim time to live', async () => {
    const user = await insertUser(db);

    const first = await linking().startLink(user);
    const again = await linking().startLink(user);

    expect(first.ok && first.value.code).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(first.ok && first.value.expiresAt).toBe(now + dayMs);
    expect(again.ok && again.value.code).toBe(first.ok && first.value.code);
  });

  it('links the numeric id in one step and verifies the claim', async () => {
    const user = await insertUser(db);
    const id = telegramId();

    const linked = await linking().redeem(start(await codeFor(user), id, 'Some_Person'));
    const accounts = await drizzleClaimRepository(db).listLinked(user, 'telegram');

    expect(linked.ok && linked.value.state).toBe('verified');
    expect(accounts).toEqual([
      expect.objectContaining({
        handle: { platform: 'telegram', value: 'some_person' },
        accountId: { platform: 'telegram', value: id, numericId: id },
      }),
    ]);
    await expect(linking().openLink(user)).resolves.toBeUndefined();
  });

  it('falls back to the numeric id as the handle when the account has no username', async () => {
    const user = await insertUser(db);
    const id = telegramId();

    const linked = await linking().redeem(start(await codeFor(user), id));

    expect(linked.ok && linked.value.handle.value).toBe(id);
  });

  it('answers a used code by who presses it', async () => {
    const user = await insertUser(db);
    const id = telegramId();
    const code = await codeFor(user);
    await linking().redeem(start(code, id));

    await expect(linking().redeem(start(code, id))).resolves.toEqual({
      ok: false,
      error: 'account_already_linked',
    });
    await expect(linking().redeem(start(code, telegramId()))).resolves.toEqual({
      ok: false,
      error: 'code_used',
    });
  });

  it('refuses a numeric id another person has linked', async () => {
    const owner = await insertUser(db);
    const other = await insertUser(db);
    const id = telegramId();
    await linking().redeem(start(await codeFor(owner), id));

    const refused = await linking().redeem(start(await codeFor(other), id));

    expect(refused).toEqual({ ok: false, error: 'account_owned_elsewhere' });
    await expect(drizzleClaimRepository(db).listLinked(other, 'telegram')).resolves.toEqual([]);
  });

  it('refuses unknown and expired codes', async () => {
    const user = await insertUser(db);
    const code = await codeFor(user);
    now += dayMs;

    await expect(linking().redeem(start(code, telegramId()))).resolves.toEqual({
      ok: false,
      error: 'code_expired',
    });
    await expect(linking().redeem(start('unknown-code', telegramId()))).resolves.toEqual({
      ok: false,
      error: 'code_unknown',
    });
  });

  it('stops at the per-platform account limit', async () => {
    const user = await insertUser(db);
    await linking(1).redeem(start(await codeFor(user), telegramId()));

    const second = await linking(1).startLink(user);

    expect(second).toEqual({ ok: false, error: { kind: 'claim_limit_reached', limit: 1 } });
  });

  it('moves the poll offset past every update it handles and never back', async () => {
    const user = await insertUser(db);
    const handled = start(await codeFor(user), telegramId());

    await linking().redeem(handled);
    await linking().redeem({ ...start('unknown-code', telegramId()), updateId: 5 });
    await linking().skip(3);

    await expect(linking().nextOffset()).resolves.toBe(handled.updateId + 1);
    await linking().skip(handled.updateId + 10);
    await expect(linking().nextOffset()).resolves.toBe(handled.updateId + 11);
  });
});
