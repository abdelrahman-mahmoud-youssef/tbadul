import {
  claimResponse,
  errorEnvelope,
  hideRequest,
  linkedAccountsResponse,
} from '@engagement-exchange/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import {
  call,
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

describe.skipIf(databaseUrl === null)('hiding a linked account from tasks', () => {
  let test: TestApi;

  afterEach(async () => {
    await test.close();
  });

  const linked = async (user: User) => {
    const handle = uniqueHandle('creator');
    const claim = parsed(claimResponse, await startClaim(test, user, handle)).claim;
    follow(test.world, handle, claim.verificationAccount?.handle ?? '');
    await verifyClaim(test, user, claim.id);
    return claim.id;
  };

  const hide = (user: User, id: string, hidden: boolean) =>
    call(test.app, 'PATCH', `/api/linked-accounts/${id}/hidden`, {
      cookie: user.cookie,
      body: { hidden },
    });

  it('answers not_found while the switch is off', async () => {
    test = await startApi({ EXCHANGE_ENABLED: 'true' });
    await seedPool(test);
    const user = await signUp(test.app);
    const id = await linked(user);

    const refused = await hide(user, id, true);

    expect(refused.status).toBe(404);
  });

  it('hides and shows an account for its owner, lists the platform rules and refuses others', async () => {
    test = await startApi({ EXCHANGE_ENABLED: 'true', ACCOUNT_HIDE_ENABLED: 'true' });
    await seedPool(test);
    const owner = await signUp(test.app);
    const stranger = await signUp(test.app);
    const id = await linked(owner);

    const hidden = await hide(owner, id, true);
    const listed = await call(test.app, 'GET', '/api/linked-accounts', { cookie: owner.cookie });
    const foreign = await hide(stranger, id, false);
    const shown = await hide(owner, id, false);

    expect(parsed(hideRequest, hidden)).toEqual({ hidden: true });
    const [tiktok] = parsed(linkedAccountsResponse, listed).platforms;
    expect(tiktok?.accounts).toEqual([expect.objectContaining({ claimId: id, hidden: true })]);
    expect(tiktok?.rules.map((rule) => rule.rule)).toEqual([
      'public_account',
      'following_visible',
      'min_followers',
      'min_posts',
      'recent_activity',
    ]);
    expect(errorOf(foreign).code).toBe('claim_not_found');
    expect(parsed(hideRequest, shown)).toEqual({ hidden: false });
  });
});
