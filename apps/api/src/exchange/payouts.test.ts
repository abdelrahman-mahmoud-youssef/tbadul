import {
  adminPayoutPage,
  adminPayoutResponse,
  errorEnvelope,
  meResponse,
  payoutPage,
  payoutResponse,
  walletResponse,
} from '@engagement-exchange/contracts';
import { afterEach, describe, expect, it } from 'vitest';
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
  type User,
} from '../testing/harness.ts';

const errorOf = (reply: { readonly body: unknown }) => errorEnvelope.parse(reply.body).error;

const hourMs = 3_600_000;

describe.skipIf(databaseUrl === null)('withdrawals', () => {
  let test: TestApi;

  afterEach(async () => {
    await test.close();
  });

  const withdraw = (user: User, destination = '01012345678', amountMinor = '20000') =>
    call(test.app, 'POST', '/api/wallet/payouts', {
      cookie: user.cookie,
      body: { amountMinor, channel: 'vodafone_cash', destination },
    });

  it('answers exactly as before while withdrawals are off', async () => {
    test = await startApi({ EXCHANGE_ENABLED: 'true' });
    const member = await signUp(test.app);
    await credit(test, member, 50_000n, 'user_earnings');

    const me = parsed(
      meResponse,
      await call(test.app, 'GET', '/api/me', { cookie: member.cookie }),
    );
    const list = await call(test.app, 'GET', '/api/wallet/payouts', { cookie: member.cookie });
    const bare = await call(test.app, 'POST', '/api/wallet/payouts', { cookie: member.cookie });
    const full = await withdraw(member);

    expect(me.features).toMatchObject({ withdrawals: false, notifications: false });
    expect(parsed(payoutPage, list)).toEqual({ items: [] });
    expect(errorOf(bare).code).toBe('payouts_unavailable');
    expect(errorOf(full).code).toBe('payouts_unavailable');
  });

  it('waits a day on a new destination, masks it to the member and settles it by an admin', async () => {
    test = await startApi({ EXCHANGE_ENABLED: 'true', WITHDRAWALS_ENABLED: 'true' });
    const member = await signUp(test.app);
    const admin = await enableTwoFactor(test, await signUpAdmin(test));
    await credit(test, member, 50_000n, 'user_earnings');

    const early = await withdraw(member);
    test.world.clock.advance(24 * hourMs);
    const requested = await withdraw(member);
    const second = await withdraw(member);
    const listed = await call(test.app, 'GET', '/api/wallet/payouts', { cookie: member.cookie });
    const queue = await call(test.app, 'GET', '/api/admin/payouts?state=requested', {
      cookie: admin.cookie,
    });
    const asMember = await call(test.app, 'GET', '/api/admin/payouts', { cookie: member.cookie });

    expect(early.status).toBe(409);
    expect(errorOf(early).code).toBe('destination_not_ready');
    const { payout } = parsed(payoutResponse, requested);
    expect(payout).toMatchObject({ state: 'requested', destination: '•••• 678' });
    expect(errorOf(second).code).toBe('payout_open');
    expect(parsed(payoutPage, listed).items.map((item) => item.destination)).toEqual(['•••• 678']);
    const row = parsed(adminPayoutPage, queue).items.find((item) => item.id === payout.id);
    expect(row).toMatchObject({ destination: '•••• 678', firstWithdrawal: true });
    expect(asMember.status).toBe(403);

    const detail = await call(test.app, 'GET', `/api/admin/payouts/${payout.id}`, {
      cookie: admin.cookie,
    });
    const settled = await call(test.app, 'POST', `/api/admin/payouts/${payout.id}/settle`, {
      cookie: admin.cookie,
      body: { reference: 'VF-777' },
    });
    const again = await call(test.app, 'POST', `/api/admin/payouts/${payout.id}/fail`, {
      cookie: admin.cookie,
      body: { reason: 'late' },
    });
    const wallet = parsed(
      walletResponse,
      await call(test.app, 'GET', '/api/wallet', { cookie: member.cookie }),
    ).wallet;

    expect(parsed(adminPayoutResponse, detail).payout).toMatchObject({
      destination: '01012345678',
      userEmail: member.email,
    });
    expect(parsed(adminPayoutResponse, settled).payout).toMatchObject({
      state: 'settled',
      reference: 'VF-777',
    });
    expect(errorOf(again)).toEqual({ code: 'payout_not_open', details: { state: 'settled' } });
    expect(wallet.earnings.amountMinor).toBe('30000');
  });

  it('returns a failed withdrawal to the wallet and refuses what the rules forbid', async () => {
    test = await startApi({ EXCHANGE_ENABLED: 'true', WITHDRAWALS_ENABLED: 'true' });
    const member = await signUp(test.app);
    const admin = await enableTwoFactor(test, await signUpAdmin(test));
    await credit(test, member, 50_000n, 'user_earnings');
    await withdraw(member);
    test.world.clock.advance(24 * hourMs);

    const small = await withdraw(member, '01012345678', '9999');
    const malformed = await call(test.app, 'POST', '/api/wallet/payouts', {
      cookie: member.cookie,
      body: { amountMinor: '20000', channel: 'carrier_pigeon', destination: '01012345678' },
    });
    const { payout } = parsed(payoutResponse, await withdraw(member));
    const failed = await call(test.app, 'POST', `/api/admin/payouts/${payout.id}/fail`, {
      cookie: admin.cookie,
      body: { reason: 'wrong number' },
    });
    const wallet = parsed(
      walletResponse,
      await call(test.app, 'GET', '/api/wallet', { cookie: member.cookie }),
    ).wallet;

    expect(errorOf(small)).toEqual({
      code: 'payout_below_minimum',
      details: { minimumMinor: '10000' },
    });
    expect(malformed.status).toBe(400);
    expect(JSON.stringify(malformed.body)).not.toContain('01012345678');
    expect(parsed(adminPayoutResponse, failed).payout).toMatchObject({
      state: 'failed',
      failureReason: 'wrong number',
    });
    expect(wallet.earnings.amountMinor).toBe('50000');
  });
});
