import { randomUUID } from 'node:crypto';
import { announcementResponse } from '@engagement-exchange/contracts';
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

describe.skipIf(databaseUrl === null)('the announcement banner', () => {
  let test: TestApi;

  afterEach(async () => {
    await test.close();
  });

  it('answers not_found while the switch is off', async () => {
    test = await startApi({ EXCHANGE_ENABLED: 'true' });
    const member = await signUp(test.app);

    const shown = await call(test.app, 'GET', '/api/announcement', { cookie: member.cookie });

    expect(shown.status).toBe(404);
  });

  it('publishes one live announcement, hides it per user once dismissed and retires it', async () => {
    test = await startApi({ EXCHANGE_ENABLED: 'true', ANNOUNCEMENT_BANNER_ENABLED: 'true' });
    const admin = await enableTwoFactor(test, await signUpAdmin(test));
    const member = await signUp(test.app);
    const other = await signUp(test.app);
    const publish = (body: Record<string, unknown>) =>
      call(test.app, 'PUT', '/api/admin/announcement', { cookie: admin.cookie, body });
    const shownTo = async (cookie: string) =>
      parsed(announcementResponse, await call(test.app, 'GET', '/api/announcement', { cookie }))
        .announcement;

    const first = parsed(announcementResponse, await publish({ body: 'old note' }));
    const live = parsed(
      announcementResponse,
      await publish({
        body: '  maintenance tonight  ',
        link: { url: 'https://example.test/notice', label: 'details' },
      }),
    ).announcement;
    const invalid = await publish({ body: '', link: { url: 'http://insecure.test', label: 'x' } });
    const byMember = await call(test.app, 'PUT', '/api/admin/announcement', {
      cookie: member.cookie,
      body: { body: 'nope' },
    });
    const beforeDismiss = await shownTo(member.cookie);
    const dismissed = await call(test.app, 'POST', `/api/announcement/${live?.id ?? ''}/dismiss`, {
      cookie: member.cookie,
    });
    const unknown = await call(test.app, 'POST', `/api/announcement/${randomUUID()}/dismiss`, {
      cookie: member.cookie,
    });
    const afterDismiss = await shownTo(member.cookie);
    const forOther = await shownTo(other.cookie);
    const retired = await call(test.app, 'DELETE', '/api/admin/announcement', {
      cookie: admin.cookie,
    });

    expect(first.announcement?.body).toBe('old note');
    expect(live).toMatchObject({
      body: 'maintenance tonight',
      link: { url: 'https://example.test/notice', label: 'details' },
    });
    expect(invalid.status).toBe(400);
    expect(byMember.status).toBe(403);
    expect(beforeDismiss?.id).toBe(live?.id);
    expect(dismissed.status).toBe(204);
    expect(unknown.status).toBe(404);
    expect(afterDismiss).toBeNull();
    expect(forOther?.id).toBe(live?.id);
    expect(retired.status).toBe(204);
    await expect(shownTo(other.cookie)).resolves.toBeNull();
  });
});
