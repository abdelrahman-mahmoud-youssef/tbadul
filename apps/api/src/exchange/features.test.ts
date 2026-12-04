import {
  campaignAnalyticsResponse,
  campaignResponse,
  claimResponse,
  errorEnvelope,
  featuresResponse,
  taskPage,
} from '@engagement-exchange/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import { follow } from '../testing/world.ts';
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
  type User,
  verifyClaim,
} from '../testing/harness.ts';

describe.skipIf(databaseUrl === null)('screens behind their own switches', () => {
  let test: TestApi;

  afterEach(async () => {
    await test.close();
  });

  const funded = async (owner: User, rewardMinor: string): Promise<string> => {
    const { campaign } = parsed(
      campaignResponse,
      await call(test.app, 'POST', '/api/campaigns', {
        cookie: owner.cookie,
        body: {
          platform: 'tiktok',
          title: 'Follow the brand',
          targets: [{ kind: 'follow', account: uniqueHandle('brand'), slots: 2, rewardMinor }],
        },
      }),
    );
    await call(test.app, 'POST', `/api/campaigns/${campaign.id}/fund`, { cookie: owner.cookie });
    return campaign.id;
  };

  const linked = async (): Promise<User> => {
    const performer = await signUp(test.app);
    const handle = uniqueHandle('performer');
    const claim = parsed(claimResponse, await startClaim(test, performer, handle)).claim;
    follow(test.world, handle, claim.verificationAccount?.handle ?? '');
    await verifyClaim(test, performer, claim.id);
    return performer;
  };

  it('tells anyone which switches are off and hides analytics behind its switch', async () => {
    test = await startApi({ EXCHANGE_ENABLED: 'true' });
    const owner = await signUp(test.app);
    await credit(test, owner, 10_000n);
    const id = await funded(owner, '500');

    const features = await call(test.app, 'GET', '/api/features');
    const analytics = await call(test.app, 'GET', `/api/campaigns/${id}/analytics`, {
      cookie: owner.cookie,
    });

    expect(Object.values(parsed(featuresResponse, features).features).some(Boolean)).toBe(false);
    expect(analytics.status).toBe(404);
  });

  it('sorts the feed by reward and shows analytics to the owner only', async () => {
    test = await startApi({
      EXCHANGE_ENABLED: 'true',
      FEED_FILTERS_ENABLED: 'true',
      CAMPAIGN_ANALYTICS_ENABLED: 'true',
    });
    await seedPool(test);
    const owner = await signUp(test.app);
    await credit(test, owner, 100_000n);
    await funded(owner, '100');
    const rich = await funded(owner, '900');
    const performer = await linked();

    const sorted = parsed(
      taskPage,
      await call(test.app, 'GET', '/api/tasks?sort=reward', { cookie: performer.cookie }),
    );
    const own = await call(test.app, 'GET', `/api/campaigns/${rich}/analytics`, {
      cookie: owner.cookie,
    });
    const foreign = await call(test.app, 'GET', `/api/campaigns/${rich}/analytics`, {
      cookie: performer.cookie,
    });

    const rewards = sorted.items.map((task) => BigInt(task.reward.amountMinor));
    expect(rewards).toEqual([...rewards].sort((a, b) => (a < b ? 1 : a > b ? -1 : 0)));
    expect(rewards.indexOf(900n)).toBeLessThan(rewards.indexOf(100n));
    expect(parsed(campaignAnalyticsResponse, own).analytics).toMatchObject({
      delivered: 0,
      spent: { amountMinor: '0' },
    });
    expect(foreign.status).toBe(404);
  });

  it('refuses Instagram until its switch and key are set', async () => {
    test = await startApi({ EXCHANGE_ENABLED: 'true' });
    const member = await signUp(test.app);

    const claim = await call(test.app, 'POST', '/api/claims', {
      cookie: member.cookie,
      body: { platform: 'instagram', account: 'someone' },
    });
    const campaign = await call(test.app, 'POST', '/api/campaigns', {
      cookie: member.cookie,
      body: {
        platform: 'instagram',
        title: 'Follow',
        targets: [{ kind: 'follow', account: 'brand', slots: 1, rewardMinor: '500' }],
      },
    });

    expect([claim.status, campaign.status]).toEqual([400, 400]);
    expect(errorEnvelope.parse(claim.body).error.code).toBe('platform_unavailable');
    await test.close();

    test = await startApi({
      EXCHANGE_ENABLED: 'true',
      INSTAGRAM_ENABLED: 'true',
      HIKERAPI_ACCESS_KEY: 'test-key',
    });
    const features = parsed(featuresResponse, await call(test.app, 'GET', '/api/features'));
    expect(features.features.instagram).toBe(true);
    const owner = await signUp(test.app);
    const liking = await call(test.app, 'POST', '/api/campaigns', {
      cookie: owner.cookie,
      body: {
        platform: 'instagram',
        title: 'Like',
        targets: [{ kind: 'like', url: 'https://www.instagram.com/p/AbC123/', slots: 1 }],
      },
    });
    expect(errorEnvelope.parse(liking.body).error).toEqual({
      code: 'campaign_invalid',
      details: { issues: ['instagram_follow_only'] },
    });
  });
});
