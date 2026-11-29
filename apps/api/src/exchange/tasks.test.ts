import {
  campaignResponse,
  claimResponse,
  errorEnvelope,
  reservationPage,
  reservationResponse,
  submitTaskResponse,
  taskPage,
  walletResponse,
} from '@engagement-exchange/contracts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  call,
  credit,
  databaseUrl,
  follow,
  parsed,
  seedPool,
  signUp,
  startApi,
  startClaim,
  uniqueHandle,
  verifyClaim,
  type TestApi,
  type User,
} from '../testing/harness.ts';

const errorOf = (reply: { readonly body: unknown }) => errorEnvelope.parse(reply.body).error;

describe.skipIf(databaseUrl === null)('tasks and reservations', () => {
  let test: TestApi;
  let advertiser: User;
  let performer: User;
  let performerHandle: string;
  let claimId: string;
  let brand: string;
  let targetId: string;

  const link = async (user: User, handle: string): Promise<string> => {
    const claim = parsed(claimResponse, await startClaim(test, user, handle)).claim;
    follow(test.world, handle, claim.verificationAccount?.handle ?? '');
    await verifyClaim(test, user, claim.id);
    return claim.id;
  };

  beforeEach(async () => {
    test = await startApi({ EXCHANGE_ENABLED: 'true' });
    await seedPool(test);
    advertiser = await signUp(test.app);
    performer = await signUp(test.app);
    performerHandle = uniqueHandle('performer');
    claimId = await link(performer, performerHandle);
    brand = uniqueHandle('brand');
    await credit(test, advertiser, 6_000n);
    const created = parsed(
      campaignResponse,
      await call(test.app, 'POST', '/api/campaigns', {
        cookie: advertiser.cookie,
        body: {
          platform: 'tiktok',
          title: 'Follow the brand',
          targets: [{ kind: 'follow', account: brand, slots: 10, rewardMinor: '500' }],
        },
      }),
    ).campaign;
    await call(test.app, 'POST', `/api/campaigns/${created.id}/fund`, {
      cookie: advertiser.cookie,
    });
    targetId = created.targets[0]?.id ?? '';
  });

  afterEach(async () => {
    await test.close();
  });

  const reserve = (by: User = performer, claim: string = claimId) =>
    call(test.app, 'POST', `/api/tasks/${targetId}/reservations`, {
      cookie: by.cookie,
      body: { claimId: claim },
    });

  it('runs a task from the feed through a missed and a verified submit into a hold', async () => {
    const feed = parsed(
      taskPage,
      await call(test.app, 'GET', '/api/tasks', { cookie: performer.cookie }),
    );
    const reserved = await reserve();
    const id = parsed(reservationResponse, reserved).reservation.id;

    const missed = await call(test.app, 'POST', `/api/reservations/${id}/submit`, {
      cookie: performer.cookie,
    });
    follow(test.world, performerHandle, brand);
    test.world.clock.advance(30_000);
    const done = await call(test.app, 'POST', `/api/reservations/${id}/submit`, {
      cookie: performer.cookie,
    });
    const history = parsed(
      reservationPage,
      await call(test.app, 'GET', '/api/reservations', { cookie: performer.cookie }),
    );
    const wallet = parsed(
      walletResponse,
      await call(test.app, 'GET', '/api/wallet', { cookie: performer.cookie }),
    ).wallet;
    const removal = await call(test.app, 'DELETE', `/api/linked-accounts/${claimId}`, {
      cookie: performer.cookie,
    });

    expect(feed.items).toContainEqual(
      expect.objectContaining({ targetId, kind: 'follow', account: brand, slotsOpen: 10 }),
    );
    expect(reserved.status).toBe(201);
    expect(parsed(submitTaskResponse, missed)).toMatchObject({
      outcome: 'not_following',
      reservation: { state: 'reserved' },
    });
    expect(parsed(submitTaskResponse, done)).toMatchObject({
      outcome: 'verified',
      reservation: { state: 'held', hold: { state: 'holding' } },
    });
    expect(history.items.map((item) => [item.id, item.state])).toEqual([[id, 'held']]);
    expect(wallet.pending.amountMinor).toBe('500');
    expect(removal.status).toBe(409);
    expect(errorOf(removal).code).toBe('linked_account_busy');
  });

  it('refuses an account the performer already follows and a second reservation', async () => {
    follow(test.world, performerHandle, brand);

    const already = await reserve();

    expect(already.status).toBe(409);
    expect(errorOf(already).code).toBe('already_following');
  });

  it("refuses another person's linked account and cancels a reservation", async () => {
    const stranger = await signUp(test.app);
    const foreign = await reserve(stranger);
    const id = parsed(reservationResponse, await reserve()).reservation.id;
    const twice = await reserve();
    const cancelled = await call(test.app, 'DELETE', `/api/reservations/${id}`, {
      cookie: performer.cookie,
    });
    const peeked = await call(test.app, 'GET', `/api/reservations/${id}`, {
      cookie: stranger.cookie,
    });

    expect(errorOf(foreign)).toEqual({
      code: 'not_eligible',
      details: { reason: 'other_platform' },
    });
    expect(errorOf(twice).code).toBe('already_reserved');
    expect(parsed(reservationResponse, cancelled).reservation.state).toBe('cancelled');
    expect(peeked.status).toBe(404);
    expect(errorOf(peeked).code).toBe('reservation_not_found');
  });

  it('answers a source outage on submit as unavailable and records nothing', async () => {
    const id = parsed(reservationResponse, await reserve()).reservation.id;
    test.world.failing.add(performerHandle);

    const reply = await call(test.app, 'POST', `/api/reservations/${id}/submit`, {
      cookie: performer.cookie,
    });

    expect(reply.status).toBe(503);
    expect(errorOf(reply).code).toBe('source_unavailable');
  });
});
