import { errorEnvelope, healthResponse, meResponse } from '@engagement-exchange/contracts';
import { describe, expect, it } from 'vitest';
import {
  call,
  databaseUrl,
  parsed,
  signIn,
  signUp,
  startApi,
  startClaim,
  uniqueHandle,
  webOrigin,
} from '../testing/harness.ts';

describe.skipIf(databaseUrl === null)('sessions', () => {
  it('signs up, signs in and answers me for each session', async () => {
    const test = await startApi();
    try {
      const user = await signUp(test.app);
      const cookie = await signIn(test.app, user.email);

      const me = await call(test.app, 'GET', '/api/me', { cookie });

      expect(cookie).not.toBe(user.cookie);
      expect(parsed(meResponse, me).user).toMatchObject({ email: user.email, role: 'user' });
    } finally {
      await test.close();
    }
  });

  it('passes a form sign-in through to Better Auth untouched', async () => {
    const test = await startApi();
    try {
      const user = await signUp(test.app);

      const signedIn = await test.app.inject({
        method: 'POST',
        url: '/api/auth/sign-in/email',
        headers: { origin: webOrigin, 'content-type': 'application/x-www-form-urlencoded' },
        payload: new URLSearchParams({
          email: user.email,
          password: 'correct horse battery staple',
        }).toString(),
      });

      expect(signedIn.statusCode).toBe(200);
      expect(String(signedIn.headers['set-cookie'])).toContain('session_token=');
    } finally {
      await test.close();
    }
  });

  it('answers 429 to sign-in attempts beyond the limit from one address', async () => {
    const test = await startApi({ AUTH_ATTEMPTS_PER_MINUTE: '3' });
    try {
      const attempt = () =>
        test.app.inject({
          method: 'POST',
          url: '/api/auth/sign-in/email',
          headers: {
            origin: webOrigin,
            'content-type': 'application/json',
            'x-forwarded-for': '203.0.113.7',
          },
          payload: { email: 'nobody@example.test', password: 'a wrong password' },
        });
      const statuses: number[] = [];
      for (let count = 0; count < 5; count += 1) statuses.push((await attempt()).statusCode);

      expect(statuses).toEqual([401, 401, 401, 429, 429]);
    } finally {
      await test.close();
    }
  });

  it('refuses every endpoint but health without a session', async () => {
    const test = await startApi();
    try {
      const refused = await Promise.all(
        [
          ['GET', '/api/me'],
          ['GET', '/api/linked-accounts'],
          ['POST', '/api/claims'],
          ['GET', '/api/claims/0196f1c4-7a1e-7000-8000-000000000000'],
          ['DELETE', '/api/claims/0196f1c4-7a1e-7000-8000-000000000000'],
          ['POST', '/api/claims/0196f1c4-7a1e-7000-8000-000000000000/verify'],
        ].map(([method, url]) => call(test.app, method as 'GET', url ?? '')),
      );
      const health = await call(test.app, 'GET', '/api/health');

      for (const reply of refused) {
        expect(reply.status).toBe(401);
        expect(errorEnvelope.parse(reply.body).error).toEqual({ code: 'unauthorized' });
      }
      expect(parsed(healthResponse, health)).toEqual({
        status: 'ok',
        database: 'up',
        sources: {
          configured: ['ensemble', 'scraptik', 'hiker', 'telegram', 'youtube'],
          leftOut: [],
          orders: {
            profile: ['ensemble'],
            follows: ['ensemble', 'scraptik'],
            liked: ['ensemble'],
          },
        },
      });
    } finally {
      await test.close();
    }
  });

  it('answers a preflight from a configured origin with credentials allowed', async () => {
    const test = await startApi();
    try {
      const preflight = await test.app.inject({
        method: 'OPTIONS',
        url: '/api/claims',
        headers: { origin: webOrigin, 'access-control-request-method': 'POST' },
      });

      expect(preflight.headers['access-control-allow-origin']).toBe(webOrigin);
      expect(preflight.headers['access-control-allow-credentials']).toBe('true');
    } finally {
      await test.close();
    }
  });

  it('logs requests without cookies, credentials or handles', async () => {
    const lines: string[] = [];
    const test = await startApi({ LOG_LEVEL: 'info' }, { write: (line) => lines.push(line) });
    try {
      const user = await signUp(test.app);
      const handle = uniqueHandle('secret');
      await call(test.app, 'GET', '/api/me', { cookie: user.cookie });
      await startClaim(test, user, handle);

      const logged = lines.join('\n');
      expect(lines.length).toBeGreaterThan(0);
      expect(logged).not.toContain(user.cookie.split('=')[1]);
      expect(logged).not.toContain(user.email);
      expect(logged).not.toContain('correct horse');
      expect(logged).not.toContain(handle);
    } finally {
      await test.close();
    }
  });
});

describe('health without a database', () => {
  it('answers degraded with 503', async () => {
    const test = await startApi({ DATABASE_URL: 'postgres://nobody:nothing@127.0.0.1:9/none' });
    try {
      const health = await call(test.app, 'GET', '/api/health');

      expect(health.status).toBe(503);
      expect(parsed(healthResponse, health)).toMatchObject({
        status: 'degraded',
        database: 'down',
      });
    } finally {
      await test.close();
    }
  });
});
