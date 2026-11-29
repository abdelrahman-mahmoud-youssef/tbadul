import { randomUUID } from 'node:crypto';
import {
  adjustmentResponse,
  adminUserResponse,
  errorEnvelope,
  userExchangeSummary,
  walletResponse,
} from '@engagement-exchange/contracts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  call,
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
    expect(wallet.available.amountMinor).toBe('10000');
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
      code: 'insufficient_funds',
      details: { requiredMinor: '500', availableMinor: '0' },
    });
    expect(parsed(userExchangeSummary, frozen).freeze?.reason).toBe('review');
    expect(errorOf(payout).code).toBe('withdrawals_frozen');
    expect(parsed(userExchangeSummary, lifted).freeze).toBeUndefined();
  });
});
