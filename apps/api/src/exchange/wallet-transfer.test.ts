import { randomUUID } from 'node:crypto';
import {
  errorEnvelope,
  featuresResponse,
  meResponse,
  statementPage,
  walletResponse,
} from '@engagement-exchange/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import {
  call,
  credit,
  databaseUrl,
  parsed,
  signUp,
  startApi,
  type TestApi,
  type User,
} from '../testing/harness.ts';

const errorOf = (reply: { readonly body: unknown }) => errorEnvelope.parse(reply.body).error;

describe.skipIf(databaseUrl === null)('two wallets and the one-way transfer', () => {
  let test: TestApi;

  afterEach(async () => {
    await test.close();
  });

  const transfer = (user: User, body: Record<string, unknown>) =>
    call(test.app, 'POST', '/api/wallet/transfers', { cookie: user.cookie, body });

  const walletOf = async (user: User) =>
    parsed(walletResponse, await call(test.app, 'GET', '/api/wallet', { cookie: user.cookie }))
      .wallet;

  it('keeps the transfer off by default and reports both balances on me', async () => {
    test = await startApi({ EXCHANGE_ENABLED: 'true' });
    const member = await signUp(test.app);
    await credit(test, member, 4_000n);
    await credit(test, member, 6_000n, 'user_earnings');

    const refused = await transfer(member, { amountMinor: '1000', key: randomUUID() });
    const me = parsed(
      meResponse,
      await call(test.app, 'GET', '/api/me', { cookie: member.cookie }),
    );
    const features = parsed(featuresResponse, await call(test.app, 'GET', '/api/features'));

    expect(refused.status).toBe(404);
    expect(features.features.walletTransfer).toBe(false);
    expect(me.wallet).toMatchObject({
      campaign: { amountMinor: '4000' },
      earnings: { amountMinor: '6000' },
      pending: { amountMinor: '0' },
    });
  });

  it('moves earnings into the campaign balance once per key and never the other way', async () => {
    test = await startApi({ EXCHANGE_ENABLED: 'true', WALLET_TRANSFER_ENABLED: 'true' });
    const member = await signUp(test.app);
    await credit(test, member, 4_000n);
    await credit(test, member, 6_000n, 'user_earnings');
    const key = randomUUID();

    const moved = await transfer(member, { amountMinor: '2500', key });
    const repeated = await transfer(member, { amountMinor: '2500', key });
    const short = await transfer(member, { amountMinor: '3501', key: randomUUID() });
    const backwards = await transfer(member, {
      amountMinor: '1000',
      key: randomUUID(),
      from: 'campaign',
      to: 'earnings',
    });
    const zero = await transfer(member, { amountMinor: '0', key: randomUUID() });
    const statement = (wallet: string) =>
      call(test.app, 'GET', `/api/wallet/entries?wallet=${wallet}`, { cookie: member.cookie });

    expect(moved.status).toBe(201);
    expect(parsed(walletResponse, repeated).wallet).toMatchObject({
      campaign: { amountMinor: '6500' },
      earnings: { amountMinor: '3500' },
    });
    expect(errorOf(short)).toEqual({
      code: 'insufficient_earnings',
      details: { requiredMinor: '3501', availableMinor: '3500' },
    });
    expect(parsed(walletResponse, backwards).wallet).toMatchObject({
      campaign: { amountMinor: '7500' },
      earnings: { amountMinor: '2500' },
    });
    expect(zero.status).toBe(400);
    expect(
      parsed(statementPage, await statement('earnings')).items.map((line) => line.kind),
    ).toEqual(['transfer', 'transfer', 'adjust']);
    expect(
      parsed(statementPage, await statement('campaign')).items.map((line) => line.amountMinor),
    ).toEqual(['1000', '2500', '4000']);
    await expect(walletOf(member)).resolves.toMatchObject({
      campaign: { amountMinor: '7500' },
      earnings: { amountMinor: '2500' },
    });
  });
});
