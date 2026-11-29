import { randomUUID } from 'node:crypto';
import {
  accountClaims,
  auth_users,
  campaignTargets,
  createDatabase,
  holds,
  ledgerEntries,
  ledgerPostings,
  linkedAccounts,
  platformAccounts,
  taskChecks,
  type Database,
  type DatabaseClient,
} from '@engagement-exchange/db';
import { providedDatabaseUrl } from '@engagement-exchange/db/testing';
import { drizzleLedger, type Transaction } from '@engagement-exchange/ledger';
import type { CheckOf, Verdict } from '@engagement-exchange/verification';
import { manualClock } from '@engagement-exchange/verification/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { drizzleHoldRepository } from './adapters/holds/drizzle-hold-repository.ts';
import {
  drizzleCampaignActivity,
  drizzleCampaignRepository,
} from './adapters/campaigns/drizzle-campaign-repository.ts';
import {
  drizzleOpenTaskWork,
  drizzleTaskReader,
  drizzleTaskStore,
} from './adapters/tasks/drizzle-task-repository.ts';
import { drizzleUnitOfWork } from './adapters/drizzle-unit-of-work.ts';
import { createCampaignWith } from './application/campaigns/create-campaign.ts';
import type { CampaignDeps } from './application/campaigns/deps.ts';
import { fundCampaignWith } from './application/campaigns/fund-campaign.ts';
import { lifecycleWith } from './application/campaigns/lifecycle.ts';
import type { TaskDeps } from './application/tasks/deps.ts';
import {
  cancelReservationWith,
  readTasksWith,
  sweepReservationsWith,
} from './application/tasks/manage-reservations.ts';
import { reserveTaskWith } from './application/tasks/reserve-task.ts';
import { submitTaskWith } from './application/tasks/submit-task.ts';
import { trustWith } from './application/trust/trust.ts';
import { drizzleTrustStore } from './adapters/trust/drizzle-trust-store.ts';
import type { ExchangeVerifier } from './ports/verifier.ts';

type Answer = 'verified' | 'not_following' | 'private' | 'not_found' | 'source_error';

const databaseUrl = providedDatabaseUrl();
const minute = 60_000;

describe.skipIf(databaseUrl === null)('tasks on PostgreSQL', () => {
  let client: DatabaseClient;
  let db: Database;
  let campaignDeps: CampaignDeps;
  let deps: TaskDeps;
  const clock = manualClock(Date.UTC(2026, 0, 1));
  const answers = new Map<string, Answer>();
  let defaultAnswer: Answer = 'not_following';

  const verdictFor = (check: CheckOf<'follows'> | CheckOf<'liked'>): Verdict<'follows'> => {
    const outcome = answers.get(check.performer.value) ?? defaultAnswer;
    const base = { check: check as CheckOf<'follows'>, attempts: [] };
    switch (outcome) {
      case 'verified':
      case 'not_following':
        return {
          ...base,
          outcome,
          source: 'scraper',
          evidence: { pagesRead: 1, listExhausted: true, entriesRead: 3 },
        };
      case 'private':
      case 'not_found':
        return { ...base, outcome, source: 'scraper' };
      case 'source_error':
        return { ...base, outcome };
    }
  };

  const verifier = {
    verify: (check: CheckOf<'follows'> | CheckOf<'liked'>) => Promise.resolve(verdictFor(check)),
  } as unknown as ExchangeVerifier;

  beforeAll(() => {
    client = createDatabase(databaseUrl ?? '');
    db = client.db;
    campaignDeps = {
      unitOfWork: drizzleUnitOfWork(db, (tx: Transaction) => ({
        campaigns: drizzleCampaignRepository(tx),
        activity: drizzleCampaignActivity(tx),
      })),
      clock,
      pricing: {
        feeRateBps: 2000n,
        feeMinMinor: 100n,
        rewardMinMinor: { follow: 50n, like: 25n, comment: 100n },
      },
    };
    deps = {
      reader: drizzleTaskReader(db),
      unitOfWork: drizzleUnitOfWork(db, (tx: Transaction) => ({
        tasks: drizzleTaskStore(tx),
        holds: drizzleHoldRepository(tx),
      })),
      verifier,
      clock,
      random: () => 0.5,
      policy: {
        reservationTtlMs: 15 * minute,
        maxOpenReservations: 5,
        dailyTaskCap: 50,
        throttleRate: 0.3,
        throttleMinSample: 10,
        reversalWindowMs: 30 * 86_400_000,
        cooldown: { stepsMs: [30_000, 60_000], afterwardsMs: 120_000 },
        plan: { holdPeriodMs: 7 * 86_400_000, checkCount: 2, minGapMs: 12 * 3_600_000 },
      },
    };
  });

  afterAll(async () => {
    await client.close();
  });

  const newUser = async (): Promise<string> => {
    const [user] = await db
      .insert(auth_users)
      .values({ name: 'user', email: `${randomUUID()}@example.test`, updatedAt: new Date() })
      .returning({ id: auth_users.id });
    return user?.id ?? '';
  };

  const newAccount = async (options: { likesVisible?: boolean } = {}) => {
    const handle = `acct_${randomUUID().slice(0, 8)}`;
    const [row] = await db
      .insert(platformAccounts)
      .values({
        platform: 'tiktok',
        externalId: randomUUID(),
        handle,
        followingVisible: true,
        likesVisible: options.likesVisible ?? false,
      })
      .returning({ id: platformAccounts.id });
    return { id: row?.id ?? '', handle };
  };

  const performer = async () => {
    const userId = await newUser();
    const account = await newAccount();
    const now = new Date(clock.now());
    const [claim] = await db
      .insert(accountClaims)
      .values({
        userId,
        platform: 'tiktok',
        platformAccountId: account.id,
        handle: account.handle,
        state: 'verified',
        eligibility: {},
        nextVerifyAt: now,
        startedAt: now,
        expiresAt: now,
      })
      .returning({ id: accountClaims.id });
    const [link] = await db
      .insert(linkedAccounts)
      .values({
        userId,
        platform: 'tiktok',
        platformAccountId: account.id,
        status: 'active',
        linkedAt: now,
        claimId: claim?.id ?? '',
      })
      .returning({ id: linkedAccounts.id });
    return { userId, linkedAccountId: link?.id ?? '', claimId: claim?.id ?? '', ...account };
  };

  const fundedTarget = async (slots: number, reward = 500n, advertiser?: string) => {
    const advertiserId = advertiser ?? (await newUser());
    const funds = 1_000_000n;
    await drizzleLedger(db).postEntry({
      idempotencyKey: randomUUID(),
      kind: 'adjust',
      ref: { type: 'test', id: advertiserId },
      currency: 'EGP',
      postings: [
        { account: { kind: 'provider_clearing', provider: 'manual' }, minor: -funds },
        { account: { kind: 'user_wallet', userId: advertiserId }, minor: funds },
      ],
    });
    const target = await newAccount();
    const created = await createCampaignWith(campaignDeps)({
      advertiserUserId: advertiserId,
      platform: 'tiktok',
      title: 'follow us',
      endsAt: null,
      targets: [{ kind: 'follow', targetAccountId: target.id, slots, rewardMinor: reward }],
    });
    if (!created.ok) throw new Error(JSON.stringify(created.error));
    const funded = await fundCampaignWith(campaignDeps)(created.value.id, advertiserId);
    if (!funded.ok) throw new Error(JSON.stringify(funded.error));
    const targetId = funded.value.targets[0]?.id ?? '';
    return { advertiserId, campaignId: funded.value.id, targetId };
  };

  const escrowOf = (campaignId: string) =>
    drizzleLedger(db).balanceOf({ kind: 'campaign_escrow', campaignId }, 'EGP');

  const pendingOf = (userId: string) =>
    drizzleLedger(db).balanceOf({ kind: 'user_pending', userId }, 'EGP');

  const slotsTaken = async (targetId: string) =>
    (await db.select().from(campaignTargets)).find((row) => row.id === targetId)?.slotsTaken;

  it('lets exactly three of eight concurrent performers take three slots', async () => {
    defaultAnswer = 'not_following';
    const { targetId } = await fundedTarget(3);
    const performers = await Promise.all(Array.from({ length: 8 }, () => performer()));

    const results = await Promise.all(
      performers.map((p) =>
        reserveTaskWith(deps)({ userId: p.userId, targetId, linkedAccountId: p.linkedAccountId }),
      ),
    );

    expect(results.filter((result) => result.ok)).toHaveLength(3);
    expect(results.flatMap((result) => (result.ok ? [] : [result.error]))).toEqual(
      Array.from({ length: 5 }, () => ({ kind: 'target_full' })),
    );
    await expect(slotsTaken(targetId)).resolves.toBe(3);
  });

  it('refuses a second live reservation of one target by one person', async () => {
    const { targetId } = await fundedTarget(5);
    const p = await performer();
    const input = { userId: p.userId, targetId, linkedAccountId: p.linkedAccountId };

    await expect(reserveTaskWith(deps)(input)).resolves.toMatchObject({ ok: true });
    await expect(reserveTaskWith(deps)(input)).resolves.toEqual({
      ok: false,
      error: { kind: 'already_reserved' },
    });
  });

  it('refuses the advertiser on their own campaign', async () => {
    const p = await performer();
    const { targetId } = await fundedTarget(5, 500n, p.userId);

    await expect(
      reserveTaskWith(deps)({ userId: p.userId, targetId, linkedAccountId: p.linkedAccountId }),
    ).resolves.toEqual({ ok: false, error: { kind: 'not_eligible', reason: 'own_target' } });
  });

  it('maps the baseline: already following is excluded, private is not eligible, an outage reserves nothing', async () => {
    const { targetId } = await fundedTarget(5);
    const following = await performer();
    const hidden = await performer();
    const unreachable = await performer();
    answers.set(following.handle, 'verified');
    answers.set(hidden.handle, 'private');
    answers.set(unreachable.handle, 'source_error');
    const reserve = (p: Awaited<ReturnType<typeof performer>>) =>
      reserveTaskWith(deps)({ userId: p.userId, targetId, linkedAccountId: p.linkedAccountId });

    await expect(reserve(following)).resolves.toEqual({
      ok: false,
      error: { kind: 'already_following' },
    });
    await expect(reserve(hidden)).resolves.toEqual({
      ok: false,
      error: { kind: 'not_eligible', reason: 'private' },
    });
    await expect(reserve(unreachable)).resolves.toEqual({
      ok: false,
      error: { kind: 'source_unavailable' },
    });
    await expect(slotsTaken(targetId)).resolves.toBe(0);
    const feed = await readTasksWith(deps).feed({ userId: following.userId, limit: 100 });
    expect(feed.map((task) => task.id)).not.toContain(targetId);
  });

  it('completes on a verified submit: holds the reward, posts once and cools down a failure', async () => {
    const { targetId, campaignId } = await fundedTarget(2, 500n);
    const p = await performer();
    answers.set(p.handle, 'not_following');
    const reserved = await reserveTaskWith(deps)({
      userId: p.userId,
      targetId,
      linkedAccountId: p.linkedAccountId,
    });
    if (!reserved.ok) throw new Error(JSON.stringify(reserved.error));
    const id = reserved.value.id;
    const escrowBefore = (await escrowOf(campaignId)).minor;

    const missed = await submitTaskWith(deps)(id, p.userId);
    expect(missed).toMatchObject({
      ok: true,
      value: { outcome: 'not_following', nextAllowedAt: clock.now() + 30_000 },
    });
    await expect(submitTaskWith(deps)(id, p.userId)).resolves.toMatchObject({
      ok: false,
      error: { kind: 'cooldown_active' },
    });

    clock.advance(30_000);
    answers.set(p.handle, 'verified');
    const done = await submitTaskWith(deps)(id, p.userId);
    expect(done).toMatchObject({
      ok: true,
      value: { outcome: 'verified', reservation: { state: 'held' } },
    });
    await expect(submitTaskWith(deps)(id, p.userId)).resolves.toEqual({
      ok: false,
      error: { kind: 'reservation_not_submittable', state: 'held' },
    });

    const entries = (await db.select().from(ledgerEntries)).filter(
      (entry) => entry.idempotencyKey === `complete:${id}`,
    );
    expect(entries).toHaveLength(1);
    await expect(pendingOf(p.userId)).resolves.toMatchObject({ minor: 500n });
    expect((await escrowOf(campaignId)).minor).toBe(escrowBefore - 500n);
    const hold = (await db.select().from(holds)).find((row) => row.reservationId === id);
    expect(hold).toMatchObject({ state: 'holding', rewardMinor: 500n, feeMinor: 100n });
    const checks = (await db.select().from(taskChecks)).filter((row) => row.reservationId === id);
    expect(checks.map((check) => check.outcome).sort()).toEqual(['not_following', 'verified']);
    await expect(drizzleOpenTaskWork(db).exists(p.claimId)).resolves.toBe(true);
  });

  it('records nothing for a source error on submit', async () => {
    const { targetId } = await fundedTarget(2);
    const p = await performer();
    answers.set(p.handle, 'not_following');
    const reserved = await reserveTaskWith(deps)({
      userId: p.userId,
      targetId,
      linkedAccountId: p.linkedAccountId,
    });
    if (!reserved.ok) throw new Error(JSON.stringify(reserved.error));
    answers.set(p.handle, 'source_error');

    await expect(submitTaskWith(deps)(reserved.value.id, p.userId)).resolves.toMatchObject({
      ok: true,
      value: { outcome: 'source_error', reservation: { state: 'reserved', nextSubmitAt: null } },
    });
    const checks = (await db.select().from(taskChecks)).filter(
      (row) => row.reservationId === reserved.value.id,
    );
    expect(checks).toEqual([]);
  });

  it('expires an overdue reservation, gives its slot back and refuses a late submit', async () => {
    const { targetId } = await fundedTarget(1);
    const p = await performer();
    answers.set(p.handle, 'not_following');
    const reserved = await reserveTaskWith(deps)({
      userId: p.userId,
      targetId,
      linkedAccountId: p.linkedAccountId,
    });
    if (!reserved.ok) throw new Error(JSON.stringify(reserved.error));
    await expect(drizzleOpenTaskWork(db).exists(p.claimId)).resolves.toBe(true);

    clock.advance(16 * minute);
    answers.set(p.handle, 'verified');
    await expect(submitTaskWith(deps)(reserved.value.id, p.userId)).resolves.toEqual({
      ok: false,
      error: { kind: 'reservation_expired' },
    });
    await expect(sweepReservationsWith(deps)(500)).resolves.toBeGreaterThanOrEqual(1);
    await expect(slotsTaken(targetId)).resolves.toBe(0);
    await expect(
      readTasksWith(deps).reservation(reserved.value.id, p.userId),
    ).resolves.toMatchObject({
      ok: true,
      value: { state: 'expired' },
    });
    await expect(drizzleOpenTaskWork(db).exists(p.claimId)).resolves.toBe(false);
  });

  it('cancels a reservation and frees its slot, once', async () => {
    const { targetId } = await fundedTarget(1);
    const p = await performer();
    answers.set(p.handle, 'not_following');
    const reserved = await reserveTaskWith(deps)({
      userId: p.userId,
      targetId,
      linkedAccountId: p.linkedAccountId,
    });
    if (!reserved.ok) throw new Error(JSON.stringify(reserved.error));

    await expect(cancelReservationWith(deps)(reserved.value.id, p.userId)).resolves.toMatchObject({
      ok: true,
      value: { state: 'cancelled' },
    });
    await expect(cancelReservationWith(deps)(reserved.value.id, p.userId)).resolves.toEqual({
      ok: false,
      error: { kind: 'reservation_not_submittable', state: 'cancelled' },
    });
    await expect(slotsTaken(targetId)).resolves.toBe(0);
  });

  it('keeps escrow equal to what the campaign owes when it is cancelled while performers reserve', async () => {
    defaultAnswer = 'not_following';
    const { targetId, campaignId, advertiserId } = await fundedTarget(6, 500n);
    const performers = await Promise.all(Array.from({ length: 6 }, () => performer()));

    const [, ...reserved] = await Promise.all([
      lifecycleWith(campaignDeps).cancel(campaignId, advertiserId),
      ...performers.map((p) =>
        reserveTaskWith(deps)({ userId: p.userId, targetId, linkedAccountId: p.linkedAccountId }),
      ),
    ]);

    const taken = reserved.filter((result) => result.ok).length;
    await expect(slotsTaken(targetId)).resolves.toBe(taken);
    expect((await escrowOf(campaignId)).minor).toBe(600n * BigInt(taken));
  });

  const trust = () =>
    trustWith({
      unitOfWork: drizzleUnitOfWork(db, (tx: Transaction) => ({ trust: drizzleTrustStore(tx) })),
      clock,
      policy: { freezeThreshold: 3, strikeWindowMs: 30 * 86_400_000 },
    });

  const reservationsOf = async (count: number) => {
    const { targetId } = await fundedTarget(count + 1);
    const p = await performer();
    const ids: string[] = [];
    for (let index = 0; index < count; index += 1) {
      const other = await fundedTarget(1);
      const reserved = await reserveTaskWith(deps)({
        userId: p.userId,
        targetId: index === 0 ? targetId : other.targetId,
        linkedAccountId: p.linkedAccountId,
      });
      if (!reserved.ok) throw new Error(JSON.stringify(reserved.error));
      ids.push(reserved.value.id);
    }
    return { userId: p.userId, ids };
  };

  it('freezes withdrawals once when three strikes land in the window at the same time', async () => {
    defaultAnswer = 'not_following';
    const { userId, ids } = await reservationsOf(3);

    const results = await Promise.all(
      ids.map((reservationId) =>
        trust().recordStrike({
          userId,
          reservationId,
          reason: 'unfollowed_after_hold',
          taskCheckId: null,
        }),
      ),
    );

    expect(results.filter((result) => result.frozen)).toHaveLength(1);
    await expect(trust().summary(userId)).resolves.toMatchObject({
      strikes: [{}, {}, {}],
      freeze: { reason: 'strikes_in_window' },
    });
  });

  it('records one strike per violation and does not count strikes outside the window', async () => {
    const { userId, ids } = await reservationsOf(3);
    const [first = '', second = '', third = ''] = ids;
    const strike = (reservationId: string) =>
      trust().recordStrike({ userId, reservationId, reason: 'admin', taskCheckId: null });

    await strike(first);
    await expect(strike(first)).resolves.toEqual({ recorded: false, frozen: false });
    await strike(second);
    clock.advance(31 * 86_400_000);
    await expect(strike(third)).resolves.toEqual({ recorded: true, frozen: false });
    await expect(trust().summary(userId)).resolves.toMatchObject({ freeze: undefined });
  });

  it('credits a wallet once per reference with the actor and memo, and lifts a freeze', async () => {
    const userId = await newUser();
    const adminId = await newUser();
    const reference = randomUUID();
    const credit = {
      reference,
      userId,
      amountMinor: 25_000n,
      memo: 'bank transfer 42',
      actorUserId: adminId,
    };

    const [first, again] = [await trust().credit(credit), await trust().credit(credit)];
    await trust().freeze(userId, 'review');
    const lifted = await trust().lift(userId, adminId);

    expect(first).toMatchObject({ ok: true });
    expect(again).toEqual(first);
    await expect(
      drizzleLedger(db).balanceOf({ kind: 'user_wallet', userId }, 'EGP'),
    ).resolves.toMatchObject({ minor: 25_000n });
    const [entry] = (await db.select().from(ledgerEntries)).filter(
      (row) => row.idempotencyKey === `adjust:${reference}`,
    );
    expect(entry).toMatchObject({ actorUserId: adminId, memo: { note: 'bank transfer 42' } });
    const legs = (await db.select().from(ledgerPostings)).filter(
      (row) => row.entryId === entry?.id,
    );
    expect(legs.reduce((sum, leg) => sum + leg.amount, 0n)).toBe(0n);
    expect(lifted).toBe(true);
    await expect(trust().summary(userId)).resolves.toMatchObject({ freeze: undefined });
  });
});
