import { randomUUID } from 'node:crypto';
import {
  accountClaims,
  auth_users,
  campaignTargets,
  campaigns,
  createDatabase,
  holds,
  ledgerEntries,
  ledgerPostings,
  linkedAccounts,
  platformAccounts,
  reservations,
  strikes,
  taskChecks,
  type Database,
  type DatabaseClient,
} from '@engagement-exchange/db';
import { providedDatabaseUrl } from '@engagement-exchange/db/testing';
import { drizzleLedger, type AccountRef, type Transaction } from '@engagement-exchange/ledger';
import {
  accountId,
  type Check,
  type CheckOf,
  type PerformerRecheck,
  type Verdict,
  type VerifyOptions,
} from '@engagement-exchange/verification';
import { manualClock } from '@engagement-exchange/verification/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { drizzleInvariants } from './adapters/reconciliation/drizzle-invariants.ts';
import { recheckJob, type RecheckJob } from './application/holds/tick.ts';
import {
  drizzleCampaignActivity,
  drizzleCampaignRepository,
} from './adapters/campaigns/drizzle-campaign-repository.ts';
import {
  drizzleHoldReader,
  drizzleHoldRepository,
} from './adapters/holds/drizzle-hold-repository.ts';
import { drizzleTaskReader, drizzleTaskStore } from './adapters/tasks/drizzle-task-repository.ts';
import { drizzlePayoutStore } from './adapters/payouts/drizzle-payout-store.ts';
import { drizzleTrustStore } from './adapters/trust/drizzle-trust-store.ts';
import { lifecycleWith } from './application/campaigns/lifecycle.ts';
import { recheckWith } from './application/holds/recheck.ts';
import { payoutsWith } from './application/payouts/payouts.ts';
import { submitTaskWith } from './application/tasks/submit-task.ts';
import { trustWith } from './application/trust/trust.ts';
import { createExchange, type Exchange, type ExchangeConfig } from './create-exchange.ts';
import type { Transactional, UnitOfWork } from './ports/unit-of-work.ts';
import { drizzleNotifier } from './adapters/notifications/drizzle-notifications.ts';
import { invariantIds, type InvariantResult } from './ports/reconciliation/invariant-store.ts';
import type { ExchangeVerifier } from './ports/verifier.ts';
import { corruptions, withoutRules } from './testing/reconciliation/corrupt.ts';
import { hideLinked } from './testing/hide-linked.ts';
import { insertRequestedPayout } from './testing/requested-payout.ts';

type Answer =
  | { readonly outcome: 'verified' | 'private' | 'source_error' }
  | {
      readonly outcome: 'not_following';
      readonly listExhausted: boolean;
      readonly confirmed: boolean;
    }
  | { readonly outcome: 'not_found'; readonly confirmed: boolean };

const databaseUrl = providedDatabaseUrl();
const hour = 3_600_000;
const day = 24 * hour;
const verified: Answer = { outcome: 'verified' };
const unfollowed: Answer = { outcome: 'not_following', listExhausted: true, confirmed: true };

describe.skipIf(databaseUrl === null)(
  'the re-check engine on PostgreSQL',
  () => {
    let client: DatabaseClient;
    let db: Database;
    let exchange: Exchange;
    const clock = manualClock(Date.UTC(2026, 2, 1));
    let randomValue = 0.5;
    const answers = new Map<string, Answer>();
    const countless = new Set<string>();
    const recheckCalls: { recheck: PerformerRecheck; options: VerifyOptions | undefined }[] = [];

    const answerFor = (performer: string): Answer => answers.get(performer) ?? verified;

    const listVerdict = (
      check: CheckOf<'follows'> | CheckOf<'liked'>,
      answerOf: (performer: string) => Answer,
    ): Verdict<'follows'> => {
      const answer = answerOf(check.performer.value);
      const base = { check: check as CheckOf<'follows'>, attempts: [] };
      switch (answer.outcome) {
        case 'verified':
          return {
            ...base,
            outcome: 'verified',
            source: 'scraper',
            evidence: { pagesRead: 1, listExhausted: true, entriesRead: 3 },
          };
        case 'not_following':
          return {
            ...base,
            outcome: 'not_following',
            source: 'scraper',
            confirmed: answer.confirmed,
            evidence: { pagesRead: 2, listExhausted: answer.listExhausted, entriesRead: 40 },
          };
        case 'not_found':
          return { ...base, outcome: 'not_found', source: 'scraper', confirmed: answer.confirmed };
        case 'private':
          return { ...base, outcome: 'private', source: 'scraper' };
        case 'source_error':
          return { ...base, outcome: 'source_error' };
      }
    };

    const verifierAnswering = (answerOf: (performer: string) => Answer): ExchangeVerifier => ({
      verify: ((check: Check) =>
        Promise.resolve(
          check.kind === 'profile'
            ? {
                check,
                attempts: [],
                outcome: 'verified',
                source: 'scraper',
                evidence: {
                  accountId: check.subjectId ?? accountId('tiktok', `ext_${check.subject.value}`),
                  bio: '',
                  isPrivate: false,
                  ...(!countless.has(check.subject.value) && { followingCount: 40 }),
                },
              }
            : listVerdict(check, answerOf),
        )) as ExchangeVerifier['verify'],
      verifyPerformer: (recheck, options) => {
        recheckCalls.push({ recheck, options });
        return Promise.resolve({
          follows: recheck.follows.map((target) =>
            listVerdict({ kind: 'follows', performer: recheck.performer, ...target }, answerOf),
          ),
          liked: recheck.liked.map(
            (content) =>
              listVerdict(
                { kind: 'liked', performer: recheck.performer, content },
                answerOf,
              ) as unknown as Verdict<'liked'>,
          ),
        });
      },
    });

    const verifier = verifierAnswering(answerFor);

    beforeAll(() => {
      client = createDatabase(databaseUrl ?? '');
      db = client.db;
      exchange = createExchange(config, { db, verifier, clock, random: () => randomValue });
    });

    const config: ExchangeConfig = {
      pricing: {
        feeRateBps: 2000n,
        feeMinMinor: 100n,
        rewardMinMinor: { follow: 50n, like: 25n, comment: 100n },
      },
      tasks: {
        reservationTtlMs: 15 * 60_000,
        maxOpenReservations: 5,
        dailyTaskCap: 50,
        throttleRate: 0.3,
        throttleMinSample: 10,
        reversalWindowMs: 30 * day,
        cooldown: { stepsMs: [30_000], afterwardsMs: 60_000 },
        plan: { holdPeriodMs: 7 * day, checkCount: 2, minGapMs: 12 * hour },
      },
      trust: { freezeThreshold: 3, strikeWindowMs: 30 * day },
      recheck: {
        decision: {
          extensionStepMs: day,
          maxExtensionMs: 14 * day,
          backoffMs: 6 * hour,
          outageRelease: 'release',
        },
        spot: { rate: 0.05, windowMs: 30 * day, backoffMs: 6 * hour },
        batchWindowMs: 6 * hour,
        maxPages: 10,
        spreadMs: 4 * hour,
        tickLimit: 100,
      },
      payouts: { minimumMinor: 10_000n, destinationDelayMs: day },
      notifications: true,
    };

    afterAll(async () => {
      await client.close();
    });

    beforeEach(() => {
      answers.clear();
      countless.clear();
      recheckCalls.length = 0;
      randomValue = 0.5;
    });

    const ledger = () => drizzleLedger(db);
    const balance = async (account: AccountRef) => (await ledger().balanceOf(account, 'EGP')).minor;

    const newUser = async (): Promise<string> => {
      const [user] = await db
        .insert(auth_users)
        .values({ name: 'user', email: `${randomUUID()}@example.test`, updatedAt: new Date() })
        .returning({ id: auth_users.id });
      return user?.id ?? '';
    };

    const newAccount = async () => {
      const handle = `acct_${randomUUID().slice(0, 8)}`;
      const [row] = await db
        .insert(platformAccounts)
        .values({
          platform: 'tiktok',
          externalId: randomUUID(),
          handle,
          followingVisible: true,
          likesVisible: true,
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
      await db.insert(linkedAccounts).values({
        userId,
        platform: 'tiktok',
        platformAccountId: account.id,
        status: 'active',
        linkedAt: now,
        claimId: claim?.id ?? '',
      });
      return { userId, claimId: claim?.id ?? '', ...account };
    };

    type Performer = Awaited<ReturnType<typeof performer>>;

    const fundedCampaign = async (slots: number, reward = 500n) => {
      const advertiserId = await newUser();
      await ledger().postEntry({
        idempotencyKey: randomUUID(),
        kind: 'adjust',
        ref: { type: 'test', id: advertiserId },
        currency: 'EGP',
        postings: [
          { account: { kind: 'provider_clearing', provider: 'manual' }, minor: -1_000_000n },
          { account: { kind: 'user_campaign', userId: advertiserId }, minor: 1_000_000n },
        ],
      });
      const campaign = await exchange.campaigns.create({
        advertiserUserId: advertiserId,
        platform: 'tiktok',
        title: 'follow us',
        endsAt: null,
        targets: [
          {
            kind: 'follow',
            account: `brand_${randomUUID().slice(0, 8)}`,
            slots,
            rewardMinor: reward,
          },
        ],
      });
      if (!campaign.ok) throw new Error(JSON.stringify(campaign.error));
      const funded = await exchange.campaigns.fund(campaign.value.id, advertiserId);
      if (!funded.ok) throw new Error(JSON.stringify(funded.error));
      return {
        advertiserId,
        campaignId: funded.value.id,
        targetId: funded.value.targets[0]?.id ?? '',
      };
    };

    const held = async (p: Performer, targetId: string) => {
      answers.set(p.handle, unfollowed);
      const reserved = await exchange.tasks.reserve({
        userId: p.userId,
        targetId,
        claimId: p.claimId,
      });
      if (!reserved.ok) throw new Error(JSON.stringify(reserved.error));
      answers.set(p.handle, verified);
      const submitted = await exchange.tasks.submit(reserved.value.id, p.userId);
      if (!submitted.ok || submitted.value.outcome !== 'verified') {
        throw new Error(JSON.stringify(submitted));
      }
      return reserved.value.id;
    };

    const queued: RecheckJob[] = [];
    const tick = async () => {
      queued.length = 0;
      await exchange.holds.tick({
        enqueue: (name, payload) => {
          expect(name).toBe(recheckJob);
          queued.push(payload as RecheckJob);
          return Promise.resolve('job');
        },
      });
      for (const job of queued)
        await exchange.holds.recheckPerformer(job.performerPlatformAccountId);
      return queued.length;
    };

    const holdOf = async (reservationId: string) =>
      (await db.select().from(holds)).find((row) => row.reservationId === reservationId);

    const reservationRow = async (id: string) =>
      (await db.select().from(reservations)).find((row) => row.id === id);

    const checksOf = async (reservationId: string) =>
      (await db.select().from(taskChecks)).filter((row) => row.reservationId === reservationId);

    const slotsTaken = async (targetId: string) =>
      (await db.select().from(campaignTargets)).find((row) => row.id === targetId)?.slotsTaken;

    const campaignState = async (id: string) =>
      (await db.select().from(campaigns)).find((row) => row.id === id)?.state;

    it('releases a hold at its end: the reward reaches the wallet once and the campaign completes', async () => {
      const { campaignId, targetId } = await fundedCampaign(1);
      const p = await performer();
      const reservationId = await held(p, targetId);
      const escrowBefore = await balance({ kind: 'campaign_escrow', campaignId });

      clock.advance(7 * day);
      await tick();
      await tick();

      expect(await holdOf(reservationId)).toMatchObject({
        state: 'released',
        resolutionReason: 'verified',
        spotCheckAt: null,
      });
      expect((await reservationRow(reservationId))?.state).toBe('released');
      await expect(balance({ kind: 'user_earnings', userId: p.userId })).resolves.toBe(500n);
      await expect(balance({ kind: 'user_earnings_pending', userId: p.userId })).resolves.toBe(0n);
      const hold = await holdOf(reservationId);
      const entries = (await db.select().from(ledgerEntries)).filter(
        (row) => row.idempotencyKey === `release:${hold?.id ?? ''}`,
      );
      expect(entries).toHaveLength(1);
      const legs = (await db.select().from(ledgerPostings))
        .filter((row) => row.entryId === entries[0]?.id)
        .map((row) => row.amount)
        .sort((a, b) => (a < b ? -1 : 1));
      expect(legs).toEqual([-500n, -100n, 100n, 500n]);
      expect(escrowBefore).toBe(100n);
      await expect(balance({ kind: 'campaign_escrow', campaignId })).resolves.toBe(0n);
      await expect(campaignState(campaignId)).resolves.toBe('completed');
      expect((await checksOf(reservationId)).map((row) => [row.purpose, row.outcome])).toEqual([
        ['submit', 'verified'],
        ['gate', 'verified'],
      ]);
      expect(recheckCalls[0]?.options).toEqual({ priority: 'background', pageCap: 10 });
      expect(recheckCalls[0]?.recheck.performerFollowingCount).toBe(40);
    });

    it('reverses a confirmed unfollow read to its end: the reward goes back to escrow and the slot reopens', async () => {
      const { campaignId, targetId } = await fundedCampaign(2);
      const p = await performer();
      const reservationId = await held(p, targetId);
      const escrowHeld = await balance({ kind: 'campaign_escrow', campaignId });

      answers.set(p.handle, unfollowed);
      clock.advance(7 * day);
      await tick();
      await tick();

      expect(await holdOf(reservationId)).toMatchObject({
        state: 'reversed',
        resolutionReason: 'unfollowed',
      });
      expect(await reservationRow(reservationId)).toMatchObject({
        state: 'reversed',
        reversalReason: 'unfollowed',
      });
      await expect(balance({ kind: 'user_earnings_pending', userId: p.userId })).resolves.toBe(0n);
      await expect(balance({ kind: 'user_earnings', userId: p.userId })).resolves.toBe(0n);
      await expect(balance({ kind: 'campaign_escrow', campaignId })).resolves.toBe(
        escrowHeld + 500n,
      );
      await expect(slotsTaken(targetId)).resolves.toBe(0);
      await expect(campaignState(campaignId)).resolves.toBe('active');
      expect((await db.select().from(strikes)).some((row) => row.userId === p.userId)).toBe(false);

      const next = await performer();
      await expect(held(next, targetId)).resolves.toBeTypeOf('string');
    });

    it('never reverses a negative that one source gave, that a short list gave, or that came with an outage', async () => {
      const { campaignId, targetId } = await fundedCampaign(4);
      const lone = await performer();
      const short = await performer();
      const down = await performer();
      const hidden = await performer();
      const ids = [
        await held(lone, targetId),
        await held(short, targetId),
        await held(down, targetId),
        await held(hidden, targetId),
      ];
      answers.set(lone.handle, { outcome: 'not_following', listExhausted: true, confirmed: false });
      answers.set(short.handle, {
        outcome: 'not_following',
        listExhausted: false,
        confirmed: true,
      });
      answers.set(down.handle, { outcome: 'source_error' });
      answers.set(hidden.handle, { outcome: 'private' });
      const escrow = await balance({ kind: 'campaign_escrow', campaignId });

      clock.advance(7 * day);
      await tick();

      for (const id of ids) expect((await holdOf(id))?.state).toBe('holding');
      expect((await checksOf(ids[0] ?? '')).at(-1)?.outcome).toBe('inconclusive');
      expect((await checksOf(ids[1] ?? '')).at(-1)?.outcome).toBe('inconclusive');
      expect((await checksOf(ids[2] ?? '')).map((row) => row.purpose)).toEqual(['submit']);
      expect((await checksOf(ids[3] ?? '')).at(-1)?.outcome).toBe('private');
      expect(await holdOf(ids[3] ?? '')).toMatchObject({ blockedReason: 'private' });
      await expect(balance({ kind: 'campaign_escrow', campaignId })).resolves.toBe(escrow);
      await expect(slotsTaken(targetId)).resolves.toBe(4);
    });

    it('extends a hidden list up to the cap, then reverses it as unverifiable', async () => {
      const { campaignId, targetId } = await fundedCampaign(1);
      const p = await performer();
      const reservationId = await held(p, targetId);
      answers.set(p.handle, { outcome: 'private' });

      clock.advance(7 * day);
      await tick();
      expect(await holdOf(reservationId)).toMatchObject({ state: 'holding' });
      clock.advance(7 * day);
      await tick();
      expect(await holdOf(reservationId)).toMatchObject({ state: 'holding' });
      clock.advance(8 * day);
      await tick();

      expect(await holdOf(reservationId)).toMatchObject({
        state: 'reversed',
        resolutionReason: 'unverifiable',
      });
      await expect(balance({ kind: 'campaign_escrow', campaignId })).resolves.toBe(600n);
    });

    it('waits through an outage, then releases on the outage policy and queues a spot check', async () => {
      const { targetId } = await fundedCampaign(1);
      const p = await performer();
      const reservationId = await held(p, targetId);
      answers.set(p.handle, { outcome: 'source_error' });

      clock.advance(7 * day);
      await tick();
      const waiting = await holdOf(reservationId);
      expect(waiting).toMatchObject({ state: 'holding' });
      expect(waiting?.nextCheckAt.getTime()).toBe(clock.now() + 6 * hour);

      clock.advance(15 * day);
      await tick();

      const released = await holdOf(reservationId);
      expect(released).toMatchObject({ state: 'released', resolutionReason: 'unverified_cap' });
      expect(released?.spotCheckAt?.getTime()).toBe(clock.now() + 6 * hour);
      await expect(balance({ kind: 'user_earnings', userId: p.userId })).resolves.toBe(500n);
    });

    it('asks the verifier once per performer for every hold in the batch window', async () => {
      const p = await performer();
      const targets = [await fundedCampaign(1), await fundedCampaign(1), await fundedCampaign(1)];
      const ids: string[] = [];
      for (const { targetId } of targets) ids.push(await held(p, targetId));
      answers.set(p.handle, verified);

      clock.advance(7 * day);
      await tick();

      const calls = recheckCalls.filter((call) => call.recheck.performer.value === p.handle);
      expect(calls).toHaveLength(1);
      expect(calls[0]?.recheck.follows).toHaveLength(3);
      for (const id of ids) expect((await holdOf(id))?.state).toBe('released');
    });

    it('records a strike for an unfollow a spot check confirms, without taking the reward back', async () => {
      const { targetId } = await fundedCampaign(1);
      const p = await performer();
      const reservationId = await held(p, targetId);
      randomValue = 0.01;

      clock.advance(7 * day);
      await tick();
      expect((await holdOf(reservationId))?.spotCheckAt).not.toBeNull();

      answers.set(p.handle, { outcome: 'source_error' });
      clock.advance(day);
      await tick();
      expect((await holdOf(reservationId))?.spotCheckAt).not.toBeNull();

      answers.set(p.handle, unfollowed);
      clock.advance(day);
      await tick();

      expect((await holdOf(reservationId))?.spotCheckAt).toBeNull();
      const recorded = (await db.select().from(strikes)).filter((row) => row.userId === p.userId);
      expect(recorded).toMatchObject([{ reservationId, reason: 'unfollowed_after_hold' }]);
      expect(recorded[0]?.taskCheckId).toBe((await checksOf(reservationId)).at(-1)?.id);
      await expect(balance({ kind: 'user_earnings', userId: p.userId })).resolves.toBe(500n);
      expect((await checksOf(reservationId)).at(-1)).toMatchObject({
        purpose: 'spot',
        outcome: 'not_following',
      });
    });

    it('keeps the escrow whole when an advertiser cancels while a hold is reversed', async () => {
      const { advertiserId, campaignId, targetId } = await fundedCampaign(2);
      const reversing = await performer();
      const keeping = await performer();
      await held(reversing, targetId);
      const kept = await held(keeping, targetId);
      const walletAfterFunding = await balance({ kind: 'user_campaign', userId: advertiserId });
      answers.set(reversing.handle, unfollowed);
      answers.set(keeping.handle, { outcome: 'source_error' });

      clock.advance(7 * day);
      await Promise.all([exchange.campaigns.cancel(campaignId, advertiserId), tick()]);
      await expect(campaignState(campaignId)).resolves.toBe('cancelling');

      answers.set(keeping.handle, verified);
      clock.advance(day);
      await tick();

      expect((await holdOf(kept))?.state).toBe('released');
      await expect(campaignState(campaignId)).resolves.toBe('cancelled');
      await expect(balance({ kind: 'campaign_escrow', campaignId })).resolves.toBe(0n);
      await expect(balance({ kind: 'user_campaign', userId: advertiserId })).resolves.toBe(
        walletAfterFunding + 600n,
      );
      await expect(balance({ kind: 'user_earnings', userId: keeping.userId })).resolves.toBe(500n);
      await expect(balance({ kind: 'user_earnings', userId: reversing.userId })).resolves.toBe(0n);
    });

    it('reads follows without a following count but never reverses on them', async () => {
      const { targetId } = await fundedCampaign(2);
      const staying = await performer();
      const leaving = await performer();
      const kept = await held(staying, targetId);
      const left = await held(leaving, targetId);
      countless.add(staying.handle);
      countless.add(leaving.handle);
      answers.set(staying.handle, verified);
      answers.set(leaving.handle, unfollowed);

      clock.advance(7 * day);
      await tick();

      expect((await holdOf(kept))?.state).toBe('released');
      expect((await holdOf(left))?.state).toBe('holding');
      expect((await checksOf(left)).at(-1)?.outcome).toBe('inconclusive');
      const asked = recheckCalls.find((call) => call.recheck.performer.value === leaving.handle);
      expect(asked?.recheck.performerFollowingCount).toBeUndefined();
    });

    type Crash = readonly [scope: string, method: string];

    const crashing = <Scope extends object>(
      crash: Crash,
      scopeOf: (tx: Transaction) => Scope,
    ): UnitOfWork<Scope> => ({
      run: (work) =>
        db.transaction((tx) => {
          const scope: Record<string, object> = {
            ...scopeOf(tx),
            ledger: drizzleLedger(tx),
            notifier: drizzleNotifier(tx, () => clock.now()),
          };
          const [name, method] = crash;
          const target = scope[name] as
            Record<string, (...args: unknown[]) => Promise<unknown>> | undefined;
          const real = target?.[method];
          if (target !== undefined && real !== undefined) {
            scope[name] = {
              ...target,
              [method]: async (...args: unknown[]) => {
                await real(...args);
                throw new Error(`crash after ${name}.${method}`);
              },
            };
          }
          return work(scope as Scope & Transactional);
        }),
    });

    const taskScope = (tx: Transaction) => ({
      tasks: drizzleTaskStore(tx),
      holds: drizzleHoldRepository(tx),
    });

    const campaignScope = (tx: Transaction) => ({
      campaigns: drizzleCampaignRepository(tx),
      activity: drizzleCampaignActivity(tx),
    });

    const plain = (): UnitOfWork<ReturnType<typeof taskScope>> =>
      crashing(['none', 'none'], taskScope);

    const rechecking = (
      unitOfWork: UnitOfWork<ReturnType<typeof taskScope>>,
      answering: ExchangeVerifier = verifier,
    ) =>
      recheckWith({
        holds: drizzleHoldReader(db),
        tasks: drizzleTaskReader(db),
        unitOfWork,
        verifier: answering,
        clock,
        random: () => randomValue,
        policy: config.recheck,
        recordStrike: exchange.trust.recordStrike,
        settleCampaign: () => Promise.resolve(),
      });

    const entriesKeyed = async (key: string) =>
      (await db.select().from(ledgerEntries)).filter((row) => row.idempotencyKey === key).length;

    const toTheGate = async (reservationId: string): Promise<string> => {
      clock.advance(7 * day);
      return (await holdOf(reservationId))?.id ?? '';
    };

    const reservedBy = async (p: Performer, targetId: string): Promise<string> => {
      answers.set(p.handle, unfollowed);
      const reserved = await exchange.tasks.reserve({
        userId: p.userId,
        targetId,
        claimId: p.claimId,
      });
      answers.set(p.handle, verified);
      if (!reserved.ok) throw new Error(JSON.stringify(reserved.error));
      return reserved.value.id;
    };

    const settlingCrashes: readonly Crash[] = [
      ['holds', 'save'],
      ['tasks', 'settle'],
      ['ledger', 'postEntry'],
    ];

    it.each([
      ['tasks', 'markHeld'],
      ['holds', 'insert'],
      ['ledger', 'postEntry'],
    ] as const)('persists nothing when completing a task crashes after %s.%s', async (...crash) => {
      const { campaignId, targetId } = await fundedCampaign(1);
      const p = await performer();
      const reservationId = await reservedBy(p, targetId);
      const escrow = await balance({ kind: 'campaign_escrow', campaignId });
      const crashed = submitTaskWith({
        reader: drizzleTaskReader(db),
        unitOfWork: crashing(crash, taskScope),
        verifier,
        clock,
        random: () => randomValue,
        policy: config.tasks,
      });

      await expect(crashed(reservationId, p.userId)).rejects.toThrow('crash after');

      expect((await reservationRow(reservationId))?.state).toBe('reserved');
      expect(await holdOf(reservationId)).toBeUndefined();
      expect(await checksOf(reservationId)).toEqual([]);
      await expect(balance({ kind: 'campaign_escrow', campaignId })).resolves.toBe(escrow);
      await expect(balance({ kind: 'user_earnings_pending', userId: p.userId })).resolves.toBe(0n);
      await expect(exchange.tasks.submit(reservationId, p.userId)).resolves.toMatchObject({
        ok: true,
      });
      await expect(entriesKeyed(`complete:${reservationId}`)).resolves.toBe(1);
    });

    it.each(settlingCrashes)(
      'persists nothing when a release crashes after %s.%s',
      async (...crash) => {
        const { campaignId, targetId } = await fundedCampaign(1);
        const p = await performer();
        const reservationId = await held(p, targetId);
        const holdId = await toTheGate(reservationId);
        const escrow = await balance({ kind: 'campaign_escrow', campaignId });

        await expect(rechecking(crashing(crash, taskScope)).recheckPerformer(p.id)).rejects.toThrow(
          'crash after',
        );

        expect((await holdOf(reservationId))?.state).toBe('holding');
        expect((await reservationRow(reservationId))?.state).toBe('held');
        await expect(balance({ kind: 'user_earnings_pending', userId: p.userId })).resolves.toBe(
          500n,
        );
        await expect(balance({ kind: 'user_earnings', userId: p.userId })).resolves.toBe(0n);
        await expect(balance({ kind: 'campaign_escrow', campaignId })).resolves.toBe(escrow);
        await exchange.holds.recheckPerformer(p.id);
        expect((await holdOf(reservationId))?.state).toBe('released');
        await expect(entriesKeyed(`release:${holdId}`)).resolves.toBe(1);
        await expect(balance({ kind: 'user_earnings', userId: p.userId })).resolves.toBe(500n);
      },
    );

    it.each(settlingCrashes)(
      'persists nothing when a reversal crashes after %s.%s',
      async (...crash) => {
        const { campaignId, targetId } = await fundedCampaign(1);
        const p = await performer();
        const reservationId = await held(p, targetId);
        const holdId = await toTheGate(reservationId);
        const escrow = await balance({ kind: 'campaign_escrow', campaignId });
        answers.set(p.handle, unfollowed);

        await expect(rechecking(crashing(crash, taskScope)).recheckPerformer(p.id)).rejects.toThrow(
          'crash after',
        );

        expect((await holdOf(reservationId))?.state).toBe('holding');
        await expect(slotsTaken(targetId)).resolves.toBe(1);
        await expect(balance({ kind: 'user_earnings_pending', userId: p.userId })).resolves.toBe(
          500n,
        );
        await expect(balance({ kind: 'campaign_escrow', campaignId })).resolves.toBe(escrow);
        await exchange.holds.recheckPerformer(p.id);
        expect((await holdOf(reservationId))?.state).toBe('reversed');
        await expect(entriesKeyed(`reverse:${holdId}`)).resolves.toBe(1);
        await expect(balance({ kind: 'campaign_escrow', campaignId })).resolves.toBe(escrow + 500n);
      },
    );

    it.each([
      ['campaigns', 'save'],
      ['ledger', 'postEntry'],
    ] as const)('persists nothing when a cancel refund crashes after %s.%s', async (...crash) => {
      const { advertiserId, campaignId } = await fundedCampaign(2);
      const wallet = await balance({ kind: 'user_campaign', userId: advertiserId });
      const crashed = lifecycleWith({
        unitOfWork: crashing(crash, campaignScope),
        clock,
        pricing: config.pricing,
      });

      await expect(crashed.cancel(campaignId, advertiserId)).rejects.toThrow('crash after');

      await expect(campaignState(campaignId)).resolves.toBe('active');
      await expect(balance({ kind: 'user_campaign', userId: advertiserId })).resolves.toBe(wallet);
      await expect(balance({ kind: 'campaign_escrow', campaignId })).resolves.toBe(1_200n);
      await expect(exchange.campaigns.cancel(campaignId, advertiserId)).resolves.toMatchObject({
        ok: true,
      });
      await expect(entriesKeyed(`cancel_refund:${campaignId}`)).resolves.toBe(1);
      await expect(balance({ kind: 'user_campaign', userId: advertiserId })).resolves.toBe(
        wallet + 1_200n,
      );
    });

    it.each([
      ['campaigns', 'save'],
      ['ledger', 'postEntry'],
    ] as const)('persists nothing when a sweep crashes after %s.%s', async (...crash) => {
      const { advertiserId, campaignId, targetId } = await fundedCampaign(2);
      const p = await performer();
      const reservationId = await reservedBy(p, targetId);
      await exchange.campaigns.cancel(campaignId, advertiserId);
      await exchange.tasks.cancel(reservationId, p.userId);
      const wallet = await balance({ kind: 'user_campaign', userId: advertiserId });
      const crashed = lifecycleWith({
        unitOfWork: crashing(crash, campaignScope),
        clock,
        pricing: config.pricing,
      });

      await expect(crashed.close(campaignId)).rejects.toThrow('crash after');

      await expect(campaignState(campaignId)).resolves.toBe('cancelling');
      await expect(balance({ kind: 'campaign_escrow', campaignId })).resolves.toBe(600n);
      await expect(exchange.campaigns.close(campaignId)).resolves.toMatchObject({
        ok: true,
      });
      await expect(campaignState(campaignId)).resolves.toBe('cancelled');
      await expect(entriesKeyed(`sweep:${campaignId}`)).resolves.toBe(1);
      await expect(balance({ kind: 'user_campaign', userId: advertiserId })).resolves.toBe(
        wallet + 600n,
      );
    });

    it('persists nothing when a manual credit crashes after its ledger entry', async () => {
      const userId = await newUser();
      const reference = randomUUID();
      const credit = {
        reference,
        userId,
        amountMinor: 700n,
        wallet: 'campaign' as const,
        memo: 'test',
        actorUserId: userId,
      };
      const crashed = trustWith({
        unitOfWork: crashing(['ledger', 'postEntry'], (tx) => ({
          trust: drizzleTrustStore(tx),
        })),
        clock,
        policy: config.trust,
      });

      await expect(crashed.credit(credit)).rejects.toThrow('crash after');

      await expect(balance({ kind: 'user_campaign', userId })).resolves.toBe(0n);
      await expect(exchange.trust.credit(credit)).resolves.toMatchObject({
        ok: true,
      });
      await expect(exchange.trust.credit(credit)).resolves.toMatchObject({
        ok: true,
      });
      await expect(entriesKeyed(`adjust:${reference}`)).resolves.toBe(1);
      await expect(balance({ kind: 'user_campaign', userId })).resolves.toBe(700n);
    });

    it('settles a hold exactly once when a release races a reversal', async () => {
      for (let round = 0; round < 5; round += 1) {
        const { campaignId, targetId } = await fundedCampaign(1);
        const p = await performer();
        const reservationId = await held(p, targetId);
        const holdId = await toTheGate(reservationId);

        const results = await Promise.allSettled([
          rechecking(
            plain(),
            verifierAnswering(() => verified),
          ).recheckPerformer(p.id),
          rechecking(
            plain(),
            verifierAnswering(() => unfollowed),
          ).recheckPerformer(p.id),
        ]);

        expect(results.map((result) => result.status)).toEqual(['fulfilled', 'fulfilled']);
        const released = await entriesKeyed(`release:${holdId}`);
        const reversed = await entriesKeyed(`reverse:${holdId}`);
        expect(released + reversed).toBe(1);
        const state = (await holdOf(reservationId))?.state;
        expect(state).toBe(released === 1 ? 'released' : 'reversed');
        await expect(balance({ kind: 'user_earnings_pending', userId: p.userId })).resolves.toBe(
          0n,
        );
        await expect(balance({ kind: 'user_earnings', userId: p.userId })).resolves.toBe(
          released === 1 ? 500n : 0n,
        );
        await expect(balance({ kind: 'campaign_escrow', campaignId })).resolves.toBe(
          released === 1 ? 0n : 600n,
        );
      }
      await expect(exchange.reconcile()).resolves.toMatchObject({ ok: true });
    });
    const withdrawer = async (amountMinor = 50_000n) => {
      const userId = await newUser();
      await exchange.trust.credit({
        reference: randomUUID(),
        userId,
        amountMinor,
        wallet: 'earnings',
        memo: 'seed',
        actorUserId: userId,
      });
      const destination = `010${randomUUID().replaceAll('-', '').slice(0, 8)}`;
      const request = (amount: bigint) =>
        exchange.payouts.request({
          userId,
          amountMinor: amount,
          channel: 'vodafone_cash',
          destination,
        });
      await expect(request(20_000n)).resolves.toMatchObject({
        ok: false,
        error: { kind: 'destination_not_ready' },
      });
      clock.advance(day);
      return { userId, request, destination };
    };

    const requested = async (pending: ReturnType<Exchange['payouts']['request']>) => {
      const outcome = await pending;
      if (!outcome.ok) throw new Error(JSON.stringify(outcome.error, (_, v: unknown) => String(v)));
      return outcome.value;
    };

    it('moves a withdrawal into flight, then settles it against the manual clearing account', async () => {
      const { userId, request } = await withdrawer();
      const clearing = await balance({
        kind: 'provider_clearing',
        provider: 'manual',
      });

      const payout = await requested(request(20_000n));

      expect(payout).toMatchObject({ state: 'requested', firstWithdrawal: true });
      await expect(balance({ kind: 'user_earnings', userId })).resolves.toBe(30_000n);
      await expect(balance({ kind: 'payout_in_flight', userId })).resolves.toBe(20_000n);
      const settled = await exchange.payouts.decide(
        payout.id,
        { state: 'settled', reference: 'VF-123' },
        userId,
      );
      expect(settled).toMatchObject({
        ok: true,
        value: { state: 'settled', reference: 'VF-123' },
      });
      await expect(balance({ kind: 'payout_in_flight', userId })).resolves.toBe(0n);
      await expect(balance({ kind: 'provider_clearing', provider: 'manual' })).resolves.toBe(
        clearing + 20_000n,
      );
      const next = await requested(request(10_000n));
      expect(next.firstWithdrawal).toBe(false);
      await expect(entriesKeyed(`payout_settle:${payout.id}`)).resolves.toBe(1);
    });

    it('returns a failed withdrawal to the wallet and refuses a second decision', async () => {
      const { userId, request } = await withdrawer();
      const payout = await requested(request(20_000n));

      await expect(
        exchange.payouts.decide(payout.id, { state: 'failed', reason: 'wrong number' }, userId),
      ).resolves.toMatchObject({ ok: true, value: { state: 'failed' } });
      await expect(
        exchange.payouts.decide(payout.id, { state: 'settled', reference: 'late' }, userId),
      ).resolves.toMatchObject({
        ok: false,
        error: { kind: 'payout_not_open', state: 'failed' },
      });

      await expect(balance({ kind: 'user_earnings', userId })).resolves.toBe(50_000n);
      await expect(balance({ kind: 'payout_in_flight', userId })).resolves.toBe(0n);
    });

    it('refuses a withdrawal under a freeze, below the minimum, beyond the wallet or beside an open one', async () => {
      const { userId, request } = await withdrawer();

      await expect(request(9_999n)).resolves.toMatchObject({
        ok: false,
        error: { kind: 'payout_below_minimum', minimumMinor: 10_000n },
      });
      await expect(request(60_000n)).resolves.toMatchObject({
        ok: false,
        error: { kind: 'insufficient_funds', availableMinor: 50_000n },
      });
      await requested(request(10_000n));
      await expect(request(10_000n)).resolves.toMatchObject({
        ok: false,
        error: { kind: 'payout_open' },
      });
      const frozen = await withdrawer();
      await exchange.trust.freeze(frozen.userId, 'review');
      await expect(frozen.request(10_000n)).resolves.toMatchObject({
        ok: false,
        error: { kind: 'withdrawals_frozen' },
      });
      await expect(balance({ kind: 'user_earnings', userId })).resolves.toBe(40_000n);
      await expect(balance({ kind: 'user_earnings', userId: frozen.userId })).resolves.toBe(
        50_000n,
      );
    });

    it('opens one payout when the same wallet asks twice at once', async () => {
      const { userId, request } = await withdrawer(30_000n);

      const outcomes = await Promise.all([request(20_000n), request(20_000n), request(20_000n)]);

      expect(outcomes.filter((outcome) => outcome.ok)).toHaveLength(1);
      await expect(balance({ kind: 'user_earnings', userId })).resolves.toBe(10_000n);
      await expect(balance({ kind: 'payout_in_flight', userId })).resolves.toBe(20_000n);
    });

    it('decides a payout once when a settle races a failure', async () => {
      const { userId, request } = await withdrawer();
      const payout = await requested(request(20_000n));

      const outcomes = await Promise.all([
        exchange.payouts.decide(payout.id, { state: 'settled', reference: 'A' }, userId),
        exchange.payouts.decide(payout.id, { state: 'failed', reason: 'B' }, userId),
      ]);

      expect(outcomes.filter((outcome) => outcome.ok)).toHaveLength(1);
      const settled = await entriesKeyed(`payout_settle:${payout.id}`);
      const failed = await entriesKeyed(`payout_fail:${payout.id}`);
      expect(settled + failed).toBe(1);
      await expect(balance({ kind: 'user_earnings', userId })).resolves.toBe(
        settled === 1 ? 30_000n : 50_000n,
      );
    });

    it.each([
      ['payouts', 'insert'],
      ['ledger', 'postEntry'],
    ] as const)('persists nothing when a withdrawal crashes after %s.%s', async (...crash) => {
      const { userId, request, destination } = await withdrawer();
      const crashed = payoutsWith({
        unitOfWork: crashing(crash, (tx) => ({
          trust: drizzleTrustStore(tx),
          payouts: drizzlePayoutStore(tx),
        })),
        clock,
        policy: config.payouts,
      });

      await expect(
        crashed.request({
          userId,
          amountMinor: 20_000n,
          channel: 'vodafone_cash',
          destination,
        }),
      ).rejects.toThrow('crash after');
      await expect(balance({ kind: 'user_earnings', userId })).resolves.toBe(50_000n);
      await expect(exchange.payouts.list({ userId, limit: 5 })).resolves.toEqual([]);
      await requested(request(20_000n));
    });

    it.each([
      ['payouts', 'decide'],
      ['ledger', 'postEntry'],
    ] as const)('persists nothing when a settlement crashes after %s.%s', async (...crash) => {
      const { userId, request } = await withdrawer();
      const payout = await requested(request(20_000n));
      const crashed = payoutsWith({
        unitOfWork: crashing(crash, (tx) => ({
          trust: drizzleTrustStore(tx),
          payouts: drizzlePayoutStore(tx),
        })),
        clock,
        policy: config.payouts,
      });

      await expect(
        crashed.decide(payout.id, { state: 'settled', reference: 'X' }, userId),
      ).rejects.toThrow('crash after');
      await expect(exchange.payouts.find(payout.id)).resolves.toMatchObject({
        state: 'requested',
      });
      await expect(balance({ kind: 'payout_in_flight', userId })).resolves.toBe(20_000n);
      await expect(
        exchange.payouts.decide(payout.id, { state: 'settled', reference: 'X' }, userId),
      ).resolves.toMatchObject({ ok: true });
      await expect(entriesKeyed(`payout_settle:${payout.id}`)).resolves.toBe(1);
    });

    const kindsFor = async (userId: string) =>
      (await exchange.notifications.list(userId, 50)).map((item) => item.kind).sort();

    it('notifies each money event once, in the transaction that made it', async () => {
      const { advertiserId, targetId } = await fundedCampaign(2);
      const kept = await performer();
      const lost = await performer();
      const expiring = await performer();
      await held(kept, targetId);
      await held(lost, targetId);
      answers.set(lost.handle, unfollowed);
      clock.advance(7 * day);
      await tick();
      await tick();
      await tick();
      const { userId, request } = await withdrawer();
      const payout = await requested(request(20_000n));
      await exchange.payouts.decide(payout.id, { state: 'settled', reference: 'R' }, userId);
      const { targetId: other } = await fundedCampaign(1);
      await reservedBy(expiring, other);
      clock.advance(day);
      await tick();

      await expect(kindsFor(kept.userId)).resolves.toEqual(['reward_released']);
      const reversal = (await exchange.notifications.list(lost.userId, 5))[0];
      expect(reversal).toMatchObject({ kind: 'reward_reversed', reason: 'unfollowed' });
      await expect(kindsFor(userId)).resolves.toEqual(['credit_added', 'payout_settled']);
      await expect(kindsFor(expiring.userId)).resolves.toEqual(['task_expired']);
      await expect(kindsFor(advertiserId)).resolves.toEqual([]);
    });

    it('marks notifications read one at a time or all at once', async () => {
      const { userId, request } = await withdrawer();
      const payout = await requested(request(20_000n));
      await exchange.payouts.decide(payout.id, { state: 'failed', reason: 'number' }, userId);
      const [newest] = await exchange.notifications.list(userId, 5);

      await expect(exchange.notifications.unread(userId)).resolves.toBe(2);
      await expect(exchange.notifications.markRead(userId, newest?.id ?? '')).resolves.toBe(true);
      await expect(exchange.notifications.markRead(randomUUID(), newest?.id ?? '')).resolves.toBe(
        false,
      );
      await expect(exchange.notifications.unread(userId)).resolves.toBe(1);
      await expect(exchange.notifications.markAllRead(userId)).resolves.toBe(1);
      await expect(exchange.notifications.unread(userId)).resolves.toBe(0);
      expect(newest).toMatchObject({
        kind: 'payout_failed',
        reason: 'number',
        amountMinor: 20_000n,
      });
    });

    it('writes no notification while notifications are off', async () => {
      const quiet = createExchange(
        { ...config, notifications: false },
        { db, verifier, clock, random: () => randomValue },
      );
      const userId = await newUser();

      await quiet.trust.credit({
        reference: randomUUID(),
        userId,
        amountMinor: 500n,
        wallet: 'campaign',
        memo: 'seed',
        actorUserId: userId,
      });

      await expect(exchange.notifications.unread(userId)).resolves.toBe(0);
    });

    it('sums what a campaign delivered, released, reversed, spent and refunded', async () => {
      const { advertiserId, campaignId, targetId } = await fundedCampaign(3);
      const kept = await performer();
      const lost = await performer();
      await held(kept, targetId);
      await held(lost, targetId);
      answers.set(lost.handle, unfollowed);
      clock.advance(7 * day);
      await tick();
      await tick();
      await exchange.campaigns.cancel(campaignId, advertiserId);

      const analytics = await exchange.campaigns.analytics(campaignId, 30);

      expect(analytics).toMatchObject({
        delivered: 2,
        holding: 0,
        released: 1,
        reversed: 1,
        spentMinor: 600n,
        refundedMinor: 1_200n,
      });
      expect(analytics.days.reduce((sum, item) => sum + item.delivered, 0)).toBe(2);
      expect(analytics.days.reduce((sum, item) => sum + item.released, 0)).toBe(1);
    });

    const legacy = (userId: string, kind: string, minor: bigint, account = 'user_wallet') =>
      ledger().postEntry({
        idempotencyKey: randomUUID(),
        kind,
        ref: { type: 'test', id: userId },
        currency: 'EGP',
        postings: [
          { account: { kind: 'promo_pool' }, minor: -minor },
          {
            account: { kind: account as 'user_wallet' | 'payout_in_flight', userId },
            minor,
          },
        ],
      });

    const intoLegacyPending = async (userId: string) => {
      const pendingMinor = await balance({ kind: 'user_earnings_pending', userId });
      await ledger().postEntry({
        idempotencyKey: randomUUID(),
        kind: 'complete',
        ref: { type: 'test', id: userId },
        currency: 'EGP',
        postings: [
          { account: { kind: 'user_earnings_pending', userId }, minor: -pendingMinor },
          { account: { kind: 'user_pending', userId }, minor: pendingMinor },
        ],
      });
      return pendingMinor;
    };

    const legacyPayout = async (userId: string, amountMinor: bigint) => {
      await legacy(userId, 'payout_request', -amountMinor);
      await legacy(userId, 'payout_request', amountMinor, 'payout_in_flight');
      return insertRequestedPayout(db, userId, amountMinor);
    };

    const wallets = async (userId: string) => ({
      legacyWallet: await balance({ kind: 'user_wallet', userId }),
      legacyPending: await balance({ kind: 'user_pending', userId }),
      campaign: await balance({ kind: 'user_campaign', userId }),
      earnings: await balance({ kind: 'user_earnings', userId }),
      pending: await balance({ kind: 'user_earnings_pending', userId }),
    });

    it('splits every legacy wallet once into campaign money and earnings', async () => {
      const topUpOnly = await newUser();
      await legacy(topUpOnly, 'adjust', 1_000n);
      const earningsOnly = await newUser();
      await legacy(earningsOnly, 'release', 500n);
      const both = await newUser();
      await legacy(both, 'adjust', 1_000n);
      await legacy(both, 'release', 300n);
      await legacy(both, 'fund', -600n);
      await legacy(both, 'cancel_refund', 50n);
      const fullySpent = await newUser();
      await legacy(fullySpent, 'adjust', 500n);
      await legacy(fullySpent, 'fund', -500n);
      const overspent = await newUser();
      await legacy(overspent, 'adjust', 500n);
      await legacy(overspent, 'release', 400n);
      await legacy(overspent, 'fund', -800n);
      const { targetId } = await fundedCampaign(1);
      const holding = await performer();
      await held(holding, targetId);
      await legacy(holding.userId, 'adjust', 200n);
      const pendingMinor = await intoLegacyPending(holding.userId);
      const paying = await newUser();
      await legacy(paying, 'release', 30_000n);
      const payoutId = await legacyPayout(paying, 20_000n);
      const unknown = await newUser();
      await legacy(unknown, 'mystery', 70n);

      const first = await exchange.wallet.split();
      const again = await exchange.wallet.split();

      expect(first).toEqual({ holders: 7, moved: 6, refused: [unknown] });
      expect(again).toEqual({ holders: 1, moved: 0, refused: [unknown] });
      const empty = { legacyWallet: 0n, legacyPending: 0n, pending: 0n };
      await expect(wallets(topUpOnly)).resolves.toEqual({
        ...empty,
        campaign: 1_000n,
        earnings: 0n,
      });
      await expect(wallets(earningsOnly)).resolves.toEqual({
        ...empty,
        campaign: 0n,
        earnings: 500n,
      });
      await expect(wallets(both)).resolves.toEqual({ ...empty, campaign: 450n, earnings: 300n });
      await expect(wallets(fullySpent)).resolves.toEqual({ ...empty, campaign: 0n, earnings: 0n });
      await expect(wallets(overspent)).resolves.toEqual({ ...empty, campaign: 0n, earnings: 100n });
      await expect(wallets(holding.userId)).resolves.toEqual({
        ...empty,
        campaign: 200n,
        earnings: 0n,
        pending: pendingMinor,
      });
      await expect(wallets(paying)).resolves.toEqual({ ...empty, campaign: 0n, earnings: 10_000n });
      await expect(wallets(unknown)).resolves.toMatchObject({ legacyWallet: 70n, campaign: 0n });
      await expect(entriesKeyed(`wallet_split:${both}`)).resolves.toBe(1);

      await exchange.payouts.decide(payoutId, { state: 'failed', reason: 'test' }, paying);
      await expect(wallets(paying)).resolves.toMatchObject({ earnings: 30_000n });
      await legacy(both, 'sweep', 25n);
      await expect(exchange.wallet.split()).resolves.toMatchObject({ moved: 1 });
      await expect(wallets(both)).resolves.toMatchObject({ legacyWallet: 0n, campaign: 475n });
      await legacy(unknown, 'mystery', -70n);
      await expect(exchange.reconcile()).resolves.toMatchObject({ ok: true });
    });

    it('moves available earnings into the campaign balance once per key and never back', async () => {
      const userId = await newUser();
      await exchange.trust.credit({
        reference: randomUUID(),
        userId,
        amountMinor: 5_000n,
        wallet: 'earnings',
        memo: 'seed',
        actorUserId: userId,
      });
      const key = randomUUID();

      const moved = await exchange.wallet.transfer({ userId, amountMinor: 2_000n, key });
      const replayed = await exchange.wallet.transfer({ userId, amountMinor: 2_000n, key });
      const short = await exchange.wallet.transfer({
        userId,
        amountMinor: 3_001n,
        key: randomUUID(),
      });

      expect(moved).toMatchObject({ ok: true, value: { replayed: false } });
      expect(replayed).toMatchObject({ ok: true, value: { replayed: true } });
      expect(short).toEqual({
        ok: false,
        error: { kind: 'insufficient_funds', requiredMinor: 3_001n, availableMinor: 3_000n },
      });
      await expect(wallets(userId)).resolves.toMatchObject({ campaign: 2_000n, earnings: 3_000n });
      await expect(
        ledger().postEntry({
          idempotencyKey: randomUUID(),
          kind: 'transfer',
          ref: { type: 'test', id: userId },
          currency: 'EGP',
          postings: [
            { account: { kind: 'user_campaign', userId }, minor: -1_000n },
            { account: { kind: 'user_earnings', userId }, minor: 1_000n },
          ],
        }),
      ).rejects.toThrow();
      await expect(wallets(userId)).resolves.toMatchObject({ campaign: 2_000n, earnings: 3_000n });
      await exchange.trust.freeze(userId, 'review');
      await expect(
        exchange.wallet.transfer({ userId, amountMinor: 1_000n, key: randomUUID() }),
      ).resolves.toEqual({ ok: false, error: { kind: 'withdrawals_frozen' } });
      await expect(exchange.reconcile()).resolves.toMatchObject({ ok: true });
    });

    it('keeps a hidden account out of the feed and new reservations but finishes its open task', async () => {
      const { targetId } = await fundedCampaign(2);
      const p = await performer();
      answers.set(p.handle, unfollowed);
      const reserved = await exchange.tasks.reserve({
        userId: p.userId,
        targetId,
        claimId: p.claimId,
      });
      if (!reserved.ok) throw new Error(JSON.stringify(reserved.error));

      const { targetId: other } = await fundedCampaign(1);
      const visible = await exchange.tasks.feed({ userId: p.userId, limit: 500 });
      await hideLinked(db, p.claimId);
      const feed = await exchange.tasks.feed({ userId: p.userId, limit: 500 });
      answers.set(p.handle, verified);
      const submitted = await exchange.tasks.submit(reserved.value.id, p.userId);
      const refused = await exchange.tasks.reserve({
        userId: p.userId,
        targetId: other,
        claimId: p.claimId,
      });

      expect(visible.map((task) => task.id)).toContain(other);
      expect(feed).toEqual([]);
      expect(submitted).toMatchObject({ ok: true, value: { outcome: 'verified' } });
      expect(refused).toMatchObject({ ok: false, error: { kind: 'not_eligible' } });
    });

    it('reports each invariant that a corrupted ledger or schedule breaks', async () => {
      const { targetId } = await fundedCampaign(3);
      const p = await performer();
      const reservationId = await held(p, targetId);
      const seeded = {
        holdId: (await holdOf(reservationId))?.id ?? '',
        targetId,
        userId: p.userId,
      };
      const rolledBack = new Error('rolled back');

      for (const id of invariantIds) {
        let found: readonly InvariantResult[] = [];
        await db
          .transaction(async (tx) => {
            await withoutRules(tx);
            await corruptions[id](tx, seeded);
            found = await drizzleInvariants(tx).check();
            throw rolledBack;
          })
          .catch((error: unknown) => {
            if (error !== rolledBack) throw error;
          });
        expect(found.find((result) => result.id === id)?.violations, id).toBeGreaterThan(0);
      }
    });

    it('keeps every invariant through a long seeded scenario', async () => {
      let seed = 20_261_129;
      const draw = () => {
        seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
        return seed / 2_147_483_648;
      };
      const pick = <T>(items: readonly T[]): T | undefined =>
        items[Math.floor(draw() * items.length)];
      const outcomes: readonly Answer[] = [
        verified,
        verified,
        verified,
        verified,
        verified,
        unfollowed,
        { outcome: 'not_following', listExhausted: true, confirmed: false },
        { outcome: 'private' },
        { outcome: 'source_error' },
      ];
      const campaigns = await Promise.all(Array.from({ length: 16 }, () => fundedCampaign(80)));
      const crowd = await Promise.all(Array.from({ length: 200 }, () => performer()));
      const open: { id: string; performer: Performer }[] = [];
      let reservedTasks = 0;
      let completedTasks = 0;

      const reserve = async () => {
        const target = pick(campaigns);
        const who = pick(crowd);
        if (target === undefined || who === undefined) return undefined;
        answers.set(who.handle, unfollowed);
        const reserved = await exchange.tasks.reserve({
          userId: who.userId,
          targetId: target.targetId,
          claimId: who.claimId,
        });
        if (!reserved.ok) return undefined;
        reservedTasks += 1;
        return { id: reserved.value.id, performer: who };
      };
      const submit = async (task: { id: string; performer: Performer }) => {
        answers.set(task.performer.handle, draw() < 0.85 ? verified : unfollowed);
        const submitted = await exchange.tasks.submit(task.id, task.performer.userId);
        if (submitted.ok && submitted.value.outcome === 'verified') completedTasks += 1;
      };

      for (let step = 0; step < 3_300; step += 1) {
        const roll = draw();
        if (roll < 0.55) {
          const task = await reserve();
          if (task !== undefined) await submit(task);
        } else if (roll < 0.65) {
          const task = await reserve();
          if (task !== undefined) open.push(task);
        } else if (roll < 0.75) {
          const task = open.splice(Math.floor(draw() * open.length), 1)[0];
          if (task !== undefined) await submit(task);
        } else if (roll < 0.8) {
          const task = open.splice(Math.floor(draw() * open.length), 1)[0];
          if (task !== undefined) await exchange.tasks.cancel(task.id, task.performer.userId);
        } else if (roll < 0.997) {
          for (const who of crowd) answers.set(who.handle, pick(outcomes) ?? verified);
          clock.advance(Math.floor(draw() * 12 * hour));
          await tick();
        } else {
          const target = pick(campaigns);
          if (target !== undefined) {
            await exchange.campaigns.cancel(target.campaignId, target.advertiserId);
          }
        }
      }
      for (let round = 0; round < 8; round += 1) {
        for (const who of crowd) answers.set(who.handle, pick(outcomes) ?? verified);
        clock.advance(4 * day);
        await tick();
      }

      const run = await exchange.reconcile();

      expect(run.checks.filter((check) => check.violations > 0)).toEqual([]);
      expect(run.ok).toBe(true);
      expect(reservedTasks).toBeGreaterThan(1_000);
      expect(completedTasks).toBeGreaterThan(800);
    }, 600_000);
  },
  120_000,
);
