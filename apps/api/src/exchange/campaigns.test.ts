import { randomUUID } from 'node:crypto';
import {
  campaignPage,
  campaignResponse,
  cancelCampaignResponse,
  errorEnvelope,
  fundCampaignResponse,
  statementPage,
  walletResponse,
} from '@engagement-exchange/contracts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  call,
  credit,
  databaseUrl,
  parsed,
  signUp,
  startApi,
  uniqueHandle,
  type TestApi,
  type User,
} from '../testing/harness.ts';

const errorOf = (reply: { readonly body: unknown }) => errorEnvelope.parse(reply.body).error;

const followCampaign = (account: string, slots = 10) => ({
  platform: 'tiktok',
  title: 'Grow my account',
  targets: [{ kind: 'follow', account, slots, rewardMinor: '500' }],
});

describe.skipIf(databaseUrl === null)('campaigns and wallet with the exchange off', () => {
  it('does not register the exchange routes', async () => {
    const test = await startApi();
    const user = await signUp(test.app);
    const replies = await Promise.all([
      call(test.app, 'GET', '/api/campaigns', { cookie: user.cookie }),
      call(test.app, 'GET', '/api/wallet', { cookie: user.cookie }),
    ]);
    await test.close();

    expect(replies.map((reply) => reply.status)).toEqual([404, 404]);
  });
});

describe.skipIf(databaseUrl === null)('campaigns and wallet', () => {
  let test: TestApi;
  let advertiser: User;

  beforeEach(async () => {
    test = await startApi({ EXCHANGE_ENABLED: 'true' });
    advertiser = await signUp(test.app);
  });

  afterEach(async () => {
    await test.close();
  });

  const create = async (body: unknown = followCampaign(uniqueHandle('brand'))) => {
    const reply = await call(test.app, 'POST', '/api/campaigns', {
      cookie: advertiser.cookie,
      body,
    });
    expect(reply.status).toBe(201);
    return parsed(campaignResponse, reply).campaign;
  };

  it('publishes the pricing rule the create form previews', async () => {
    const reply = await call(test.app, 'GET', '/api/campaigns/pricing', {
      cookie: advertiser.cookie,
    });

    expect(reply.body).toEqual({
      feeRateBps: 2000,
      feeMin: { amountMinor: '100', currency: 'EGP' },
      rewardMin: {
        follow: { amountMinor: '50', currency: 'EGP' },
        like: { amountMinor: '25', currency: 'EGP' },
        comment: { amountMinor: '100', currency: 'EGP' },
      },
    });
  });

  it('creates a draft with the fee and budget computed from the reward', async () => {
    const handle = uniqueHandle('brand');

    const campaign = await create(followCampaign(handle));

    expect(campaign).toMatchObject({
      state: 'draft',
      budget: { amountMinor: '6000', currency: 'EGP' },
      targets: [
        {
          kind: 'follow',
          account: handle,
          slotsTotal: 10,
          reward: { amountMinor: '500' },
          fee: { amountMinor: '100' },
          progress: { open: 10, reserved: 0, held: 0, released: 0, reversed: 0 },
        },
      ],
    });
  });

  it('refuses a reward under the minimum and a video link that is not one', async () => {
    const low = await call(test.app, 'POST', '/api/campaigns', {
      cookie: advertiser.cookie,
      body: {
        platform: 'tiktok',
        title: 'cheap',
        targets: [{ kind: 'follow', account: uniqueHandle('brand'), slots: 1, rewardMinor: '1' }],
      },
    });
    const link = await call(test.app, 'POST', '/api/campaigns', {
      cookie: advertiser.cookie,
      body: {
        platform: 'tiktok',
        title: 'like',
        targets: [{ kind: 'like', url: 'nope', slots: 1 }],
      },
    });

    expect(low.status).toBe(422);
    expect(errorOf(low)).toEqual({
      code: 'campaign_invalid',
      details: { issues: ['targets.0.reward_below_minimum'] },
    });
    expect(link.status).toBe(422);
    expect(errorOf(link).code).toBe('content_invalid');
  });

  it('answers a shortfall with the amounts, then funds once however often it is asked', async () => {
    const campaign = await create();
    await credit(test, advertiser, 5_000n);

    const short = await call(test.app, 'POST', `/api/campaigns/${campaign.id}/fund`, {
      cookie: advertiser.cookie,
    });
    await credit(test, advertiser, 5_000n);
    const first = await call(test.app, 'POST', `/api/campaigns/${campaign.id}/fund`, {
      cookie: advertiser.cookie,
    });
    const again = await call(test.app, 'POST', `/api/campaigns/${campaign.id}/fund`, {
      cookie: advertiser.cookie,
    });
    const wallet = parsed(
      walletResponse,
      await call(test.app, 'GET', '/api/wallet', { cookie: advertiser.cookie }),
    ).wallet;
    const statement = parsed(
      statementPage,
      await call(test.app, 'GET', '/api/wallet/entries', { cookie: advertiser.cookie }),
    );

    expect(short.status).toBe(402);
    expect(errorOf(short)).toEqual({
      code: 'insufficient_campaign_balance',
      details: { requiredMinor: '6000', availableMinor: '5000' },
    });
    expect(first.status).toBe(200);
    expect(parsed(fundCampaignResponse, first).campaign.state).toBe('active');
    expect(again.status).toBe(200);
    expect(wallet).toMatchObject({
      campaign: { amountMinor: '4000' },
      earnings: { amountMinor: '0' },
      pending: { amountMinor: '0' },
      committed: { amountMinor: '6000' },
      frozen: false,
    });
    expect(statement.items.map((line) => [line.kind, line.amountMinor])).toEqual([
      ['fund', '-6000'],
      ['adjust', '5000'],
      ['adjust', '5000'],
    ]);
  });

  it('cancels with a refund of the open capacity and lists the campaign', async () => {
    const campaign = await create();
    await credit(test, advertiser, 6_000n);
    await call(test.app, 'POST', `/api/campaigns/${campaign.id}/fund`, {
      cookie: advertiser.cookie,
    });

    const cancelled = await call(test.app, 'POST', `/api/campaigns/${campaign.id}/cancel`, {
      cookie: advertiser.cookie,
    });
    const listed = parsed(
      campaignPage,
      await call(test.app, 'GET', '/api/campaigns', { cookie: advertiser.cookie }),
    );

    expect(parsed(cancelCampaignResponse, cancelled)).toMatchObject({
      campaign: { state: 'cancelled' },
      refunded: { amountMinor: '6000' },
    });
    expect(listed.items.map((item) => item.id)).toContain(campaign.id);
  });

  it("answers another person's campaign as unknown", async () => {
    const campaign = await create();
    const stranger = await signUp(test.app);

    const replies = await Promise.all([
      call(test.app, 'GET', `/api/campaigns/${campaign.id}`, { cookie: stranger.cookie }),
      call(test.app, 'POST', `/api/campaigns/${campaign.id}/fund`, { cookie: stranger.cookie }),
      call(test.app, 'GET', `/api/campaigns/${randomUUID()}`, { cookie: stranger.cookie }),
    ]);

    expect(replies.map((reply) => [reply.status, errorOf(reply).code])).toEqual([
      [404, 'campaign_not_found'],
      [404, 'campaign_not_found'],
      [404, 'campaign_not_found'],
    ]);
  });

  it('refuses every exchange route without a session', async () => {
    const replies = await Promise.all([
      call(test.app, 'GET', '/api/campaigns'),
      call(test.app, 'GET', '/api/wallet'),
    ]);

    expect(replies.map((reply) => reply.status)).toEqual([401, 401]);
  });

  it('answers a payout request as unavailable until payouts exist', async () => {
    const reply = await call(test.app, 'POST', '/api/wallet/payouts', {
      cookie: advertiser.cookie,
      body: { amountMinor: '5000', channel: 'vodafone_cash', destination: '01000000000' },
    });

    expect(reply.status).toBe(503);
    expect(errorOf(reply).code).toBe('payouts_unavailable');
  });
});
