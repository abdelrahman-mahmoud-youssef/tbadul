import { randomUUID } from 'node:crypto';
import {
  adminUserResponse,
  errorEnvelope,
  meResponse,
  notificationPage,
  unreadNotifications,
} from '@engagement-exchange/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import {
  call,
  databaseUrl,
  enableTwoFactor,
  parsed,
  signUp,
  signUpAdmin,
  startApi,
  type TestApi,
} from '../testing/harness.ts';

describe.skipIf(databaseUrl === null)('notifications', () => {
  let test: TestApi;

  afterEach(async () => {
    await test.close();
  });

  it('answers not found while notifications are off', async () => {
    test = await startApi({ EXCHANGE_ENABLED: 'true' });
    const member = await signUp(test.app);

    const unread = await call(test.app, 'GET', '/api/notifications/unread', {
      cookie: member.cookie,
    });

    expect(unread.status).toBe(404);
    expect(errorEnvelope.parse(unread.body).error.code).toBe('not_found');
  });

  it('tells a member about a credit and marks it read', async () => {
    test = await startApi({ EXCHANGE_ENABLED: 'true', NOTIFICATIONS_ENABLED: 'true' });
    const member = await signUp(test.app);
    const admin = await enableTwoFactor(test, await signUpAdmin(test));
    const { user } = parsed(
      adminUserResponse,
      await call(test.app, 'GET', `/api/admin/users?email=${encodeURIComponent(member.email)}`, {
        cookie: admin.cookie,
      }),
    );
    await call(test.app, 'POST', '/api/admin/adjustments', {
      cookie: admin.cookie,
      body: { reference: randomUUID(), userId: user.id, amountMinor: '2500', memo: 'welcome' },
    });

    const me = parsed(
      meResponse,
      await call(test.app, 'GET', '/api/me', { cookie: member.cookie }),
    );
    const before = await call(test.app, 'GET', '/api/notifications/unread', {
      cookie: member.cookie,
    });
    const page = parsed(
      notificationPage,
      await call(test.app, 'GET', '/api/notifications', { cookie: member.cookie }),
    );
    const read = await call(
      test.app,
      'POST',
      `/api/notifications/${page.items[0]?.id ?? ''}/read`,
      {
        cookie: member.cookie,
      },
    );
    const others = await call(test.app, 'GET', '/api/notifications', { cookie: admin.cookie });

    expect(me.features.notifications).toBe(true);
    expect(parsed(unreadNotifications, before)).toEqual({ unread: 1 });
    expect(page.items).toEqual([
      expect.objectContaining({
        kind: 'credit_added',
        amount: { amountMinor: '2500', currency: 'EGP' },
        read: false,
      }),
    ]);
    expect(parsed(unreadNotifications, read)).toEqual({ unread: 0 });
    expect(parsed(notificationPage, others).items).toEqual([]);
  });
});
