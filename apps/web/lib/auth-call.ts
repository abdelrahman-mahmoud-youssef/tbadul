import { cookies, headers } from 'next/headers';
import { env } from '@/env';

export interface AuthReply {
  readonly ok: boolean;
  readonly payload: unknown;
}

export const authCall = async (path: `/${string}`, body?: object): Promise<AuthReply> => {
  const [jar, incoming] = await Promise.all([cookies(), headers()]);
  const origin = incoming.get('origin');
  const response = await fetch(`${env.API_ORIGIN}/api/auth${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      cookie: jar.toString(),
      ...(body !== undefined && { 'content-type': 'application/json' }),
      ...(origin !== null && { origin }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  });
  const payload: unknown = await response.json().catch(() => undefined);
  return { ok: response.ok, payload };
};
