import { randomUUID } from 'node:crypto';
import type { APIRequestContext } from '@playwright/test';
import { controlOrigin, webOrigin } from './origins';
import { totpCode } from './totp';

export const password = 'correct horse battery staple';

const post = async (request: APIRequestContext, path: string, data: object): Promise<unknown> => {
  const response = await request.post(path, { data, headers: { origin: webOrigin } });
  if (!response.ok()) throw new Error(`${path} answered ${response.status()}`);
  return response.json();
};

export type Role = 'user' | 'admin' | 'secure-admin';

export const signInAs = async (request: APIRequestContext, role: Role): Promise<string> => {
  const email = `${randomUUID()}@example.test`;
  await post(request, '/api/auth/sign-up/email', { email, password, name: 'Performer' });
  if (role !== 'user') {
    const promoted = await fetch(`${controlOrigin}/admins`, {
      method: 'POST',
      body: JSON.stringify({ email }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!promoted.ok) throw new Error(`promotion answered ${promoted.status}`);
    await post(request, '/api/auth/sign-in/email', { email, password });
  }
  if (role === 'secure-admin') {
    const { totpURI } = (await post(request, '/api/auth/two-factor/enable', { password })) as {
      totpURI: string;
    };
    await post(request, '/api/auth/two-factor/verify-totp', { code: totpCode(totpURI) });
  }
  return email;
};
