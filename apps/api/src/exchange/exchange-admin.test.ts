import { randomUUID } from 'node:crypto';
import {
  adjustmentResponse,
  adminCampaignPage,
  adminCampaignResponse,
  adminUserResponse,
  adminUserSearch,
  campaignResponse,
  opsResponse,
  reconcileResponse,
  errorEnvelope,
  userExchangeSummary,
  walletResponse,
} from '@engagement-exchange/contracts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  call,
  credit,
  databaseUrl,
  enableTwoFactor,
  parsed,
  signUp,
  signUpAdmin,
  startApi,
  type TestApi,
  uniqueHandle,
  type User,
} from '../testing/harness.ts';

const errorOf = (reply: { readonly body: unknown }) => errorEnvelope.parse(reply.body).error;

describe.skipIf(databaseUrl === null)('exchange administration', () => {
  let test: TestApi;
  let admin: User;
  let member: User;

  beforeEach(async () => {
    test = await startApi({ EXCHANGE_ENABLED: 'true' });
    admin = await signUpAdmin(test);
    member = await signUp(test.app);
  });

  afterEach(async () => {
    await test.close();
  });

  const memberId = async () =>
    parsed(
      adminUserResponse,
      await call(test.app, 'GET', `/api/admin/users?email=${encodeURIComponent(member.email)}`, {
        cookie: admin.cookie,
      }),
    ).user.id;

  const adjust = (body: unknown, by: User = admin) =>
    call(test.app, 'POST', '/api/admin/adjustments', { cookie: by.cookie, body });

  it('finds users by part of a name or an email and treats wildcards as text', async () => {
    const enrolled = await enableTwoFactor(test, admin);
    const search = (q: string, by: User = enrolled) =>
      call(test.app, 'GET', `/api/admin/users/search?q=${encodeURIComponent(q)}`, {
        cookie: by.cookie,
      });

    const byName = parsed(adminUserSearch, await search('perform'));
    const byEmail = parsed(adminUserSearch, await search(member.email.slice(0, 8).toUpperCase()));
    const wildcard = parsed(adminUserSearch, await search('%_'));
    const short = await search('p');
    const asMember = await search('perform', member);

    expect(byName.items.map((user) => user.email)).toContain(member.email);
    expect(byEmail.items.map((user) => user.email)).toEqual([member.email]);
    expect(wildcard.items).toEqual([]);
    expect(short.status).toBe(400);
    expect(asMember.status).toBe(403);
  });

  it('refuses money routes to an admin without two-factor and to a member', async () => {
    const withoutTwoFactor = await call(test.app, 'GET', '/api/admin/users?email=a@example.test', {
      cookie: admin.cookie,
    });
    const asMember = await adjust(
      { reference: randomUUID(), userId: randomUUID(), amountMinor: '100', memo: 'x' },
      member,
    );

    expect(withoutTwoFactor.status).toBe(403);
    expect(errorOf(withoutTwoFactor).code).toBe('two_factor_required');
    expect(asMember.status).toBe(403);
    expect(errorOf(asMember).code).toBe('forbidden');
  });

  it('credits a wallet once per reference after the admin enrols in two-factor', async () => {
    admin = await enableTwoFactor(test, admin);
    const userId = await memberId();
    const body = { reference: randomUUID(), userId, amountMinor: '10000', memo: 'bank transfer' };

    const first = await adjust(body);
    const again = await adjust(body);
    const wallet = parsed(
      walletResponse,
      await call(test.app, 'GET', '/api/wallet', { cookie: member.cookie }),
    ).wallet;

    expect(first.status).toBe(201);
    expect(parsed(adjustmentResponse, again)).toEqual(parsed(adjustmentResponse, first));
    expect(wallet.campaign.amountMinor).toBe('10000');
  });

  it('refuses a debit beyond the balance and freezes and lifts withdrawals', async () => {
    admin = await enableTwoFactor(test, admin);
    const userId = await memberId();

    const debit = await adjust({
      reference: randomUUID(),
      userId,
      amountMinor: '-500',
      memo: 'correction',
    });
    const frozen = await call(test.app, 'POST', `/api/admin/users/${userId}/freeze`, {
      cookie: admin.cookie,
      body: { reason: 'review' },
    });
    const payout = await call(test.app, 'POST', '/api/wallet/payouts', { cookie: member.cookie });
    const lifted = await call(test.app, 'POST', `/api/admin/users/${userId}/unfreeze`, {
      cookie: admin.cookie,
    });

    expect(debit.status).toBe(402);
    expect(errorOf(debit)).toEqual({
      code: 'insufficient_campaign_balance',
      details: { requiredMinor: '500', availableMinor: '0' },
    });
    expect(parsed(userExchangeSummary, frozen).freeze?.reason).toBe('review');
    expect(errorOf(payout).code).toBe('withdrawals_frozen');
    expect(parsed(userExchangeSummary, lifted).freeze).toBeUndefined();
  });

  it('lists every advertiser campaign, suspends and lifts one, and reports operations', async () => {
    admin = await enableTwoFactor(test, admin);
    await credit(test, member, 6_000n);
    const created = parsed(
      campaignResponse,
      await call(test.app, 'POST', '/api/campaigns', {
        cookie: member.cookie,
        body: {
          platform: 'tiktok',
          title: 'Grow my account',
          targets: [
            { kind: 'follow', account: uniqueHandle('brand'), slots: 10, rewardMinor: '500' },
          ],
        },
      }),
    ).campaign;
    await call(test.app, 'POST', `/api/campaigns/${created.id}/fund`, { cookie: member.cookie });

    const listed = parsed(
      adminCampaignPage,
      await call(test.app, 'GET', '/api/admin/campaigns?state=active', { cookie: admin.cookie }),
    );
    const suspended = await call(test.app, 'POST', `/api/admin/campaigns/${created.id}/suspend`, {
      cookie: admin.cookie,
      body: { reason: 'misleading title' },
    });
    const again = await call(test.app, 'POST', `/api/admin/campaigns/${created.id}/suspend`, {
      cookie: admin.cookie,
      body: { reason: 'misleading title' },
    });
    const lifted = await call(test.app, 'POST', `/api/admin/campaigns/${created.id}/unsuspend`, {
      cookie: admin.cookie,
    });
    const reconciled = parsed(
      reconcileResponse,
      await call(test.app, 'POST', '/api/admin/ops/reconcile', { cookie: admin.cookie }),
    );
    const reconcileAsMember = await call(test.app, 'POST', '/api/admin/ops/reconcile', {
      cookie: member.cookie,
    });
    const ops = parsed(
      opsResponse,
      await call(test.app, 'GET', '/api/admin/ops', { cookie: admin.cookie }),
    );
    const asMember = await call(test.app, 'GET', '/api/admin/campaigns', {
      cookie: member.cookie,
    });

    expect(listed.items.map((item) => item.campaign.id)).toContain(created.id);
    expect(parsed(adminCampaignResponse, suspended).campaign.state).toBe('suspended');
    expect(errorOf(again).code).toBe('campaign_invalid_state');
    expect(parsed(adminCampaignResponse, lifted).campaign.state).toBe('active');
    expect(ops.queueDepth).toBeGreaterThanOrEqual(0);
    expect(ops.budgets).toEqual([]);
    expect(reconciled.invariantRun.ok).toBe(true);
    expect(reconciled.invariantRun.checks.map((check) => check.id)).toEqual([
      'I-1',
      'I-2',
      'I-3',
      'I-4',
      'I-5',
      'I-6',
      'I-7',
      'I-8',
      'I-9',
      'I-10',
    ]);
    expect(ops.invariantRun).toMatchObject({ ok: true, checks: reconciled.invariantRun.checks });
    expect(reconcileAsMember.status).toBe(403);
    expect(asMember.status).toBe(403);
  });
});
