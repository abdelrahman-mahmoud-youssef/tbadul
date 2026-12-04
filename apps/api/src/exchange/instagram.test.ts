import {
  campaignResponse,
  claimResponse,
  linkedAccountsResponse,
  reservationResponse,
  submitTaskResponse,
  taskPage,
  walletResponse,
} from '@engagement-exchange/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import {
  call,
  credit,
  databaseUrl,
  parsed,
  seedPool,
  signUp,
  startApi,
  startClaim,
  type TestApi,
  uniqueHandle,
  verifyClaim,
} from '../testing/harness.ts';
import { follow, unfollow } from '../testing/world.ts';

const dayMs = 86_400_000;

describe.skipIf(databaseUrl === null)('Instagram follow tasks', () => {
  let test: TestApi;

  afterEach(async () => {
    await test.close();
  });

  it('links an Instagram account, holds a follow, releases one and reverses another', async () => {
    test = await startApi({
      EXCHANGE_ENABLED: 'true',
      INSTAGRAM_ENABLED: 'true',
      HIKERAPI_ACCESS_KEY: 'test-key',
    });
    const pool = await seedPool(test, 'instagram');
    const link = async () => {
      const performer = await signUp(test.app);
      const handle = uniqueHandle('insta');
      const { claim } = parsed(
        claimResponse,
        await startClaim(test, performer, handle, 'instagram'),
      );
      follow(test.world, handle, claim.verificationAccount?.handle ?? pool);
      await verifyClaim(test, performer, claim.id);
      return { performer, handle, claimId: claim.id };
    };
    const kept = await link();
    const lost = await link();
    const advertiser = await signUp(test.app);
    await credit(test, advertiser, 10_000n);
    const brand = uniqueHandle('brand');
    const { campaign } = parsed(
      campaignResponse,
      await call(test.app, 'POST', '/api/campaigns', {
        cookie: advertiser.cookie,
        body: {
          platform: 'instagram',
          title: 'Follow us',
          targets: [{ kind: 'follow', account: brand, slots: 2, rewardMinor: '500' }],
        },
      }),
    );
    await call(test.app, 'POST', `/api/campaigns/${campaign.id}/fund`, {
      cookie: advertiser.cookie,
    });
    const targetId = campaign.targets[0]?.id ?? '';

    const linked = parsed(
      linkedAccountsResponse,
      await call(test.app, 'GET', '/api/linked-accounts', { cookie: kept.performer.cookie }),
    );
    const feed = parsed(
      taskPage,
      await call(test.app, 'GET', '/api/tasks', { cookie: kept.performer.cookie }),
    );
    const held = async (who: typeof kept) => {
      const { reservation } = parsed(
        reservationResponse,
        await call(test.app, 'POST', `/api/tasks/${targetId}/reservations`, {
          cookie: who.performer.cookie,
          body: { claimId: who.claimId },
        }),
      );
      follow(test.world, who.handle, brand);
      test.world.clock.advance(30_000);
      return parsed(
        submitTaskResponse,
        await call(test.app, 'POST', `/api/reservations/${reservation.id}/submit`, {
          cookie: who.performer.cookie,
        }),
      );
    };
    const keptSubmit = await held(kept);
    const lostSubmit = await held(lost);
    unfollow(test.world, lost.handle, brand);
    test.world.clock.advance(7 * dayMs + 60_000);
    const exchange = test.api.exchange;
    if (exchange === undefined) throw new Error('the exchange is off');
    for (let round = 0; round < 3; round += 1) {
      const due = await exchange.holds.duePerformers(50);
      for (const performer of due) await exchange.holds.recheckPerformer(performer);
    }
    const walletOf = async (who: typeof kept) =>
      parsed(
        walletResponse,
        await call(test.app, 'GET', '/api/wallet', { cookie: who.performer.cookie }),
      ).wallet.available.amountMinor;

    expect(linked.platforms.find((entry) => entry.platform === 'instagram')?.used).toBe(1);
    expect(feed.items).toContainEqual(
      expect.objectContaining({ targetId, platform: 'instagram', kind: 'follow', account: brand }),
    );
    expect([keptSubmit.outcome, lostSubmit.outcome]).toEqual(['verified', 'verified']);
    expect(keptSubmit.reservation.platform).toBe('instagram');
    await expect(walletOf(kept)).resolves.toBe('500');
    await expect(walletOf(lost)).resolves.toBe('0');
    await expect(exchange.reconcile()).resolves.toMatchObject({ ok: true });
  });
});
