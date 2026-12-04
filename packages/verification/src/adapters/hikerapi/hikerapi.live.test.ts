import { mkdirSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { hikerapiOrigin } from './hikerapi-client.ts';

const keyName = 'HIKERAPI_ACCESS_KEY';
const accessKey = process.env[keyName] ?? '';
const present = accessKey !== '';

console.log(present ? `${keyName} found` : `${keyName} not found`);

const recordedDir = new URL('./fixtures/recorded/', import.meta.url);

const masked = (body: unknown): unknown =>
  JSON.parse(
    JSON.stringify(body)
      .replaceAll(/"(pk|id|pk_id|strong_id__|fbid_v2|user_id)":\s*"?\d+"?/g, '"$1":"0000"')
      .replaceAll(/"(username|full_name)":\s*"[^"]*"/g, '"$1":"placeholder"')
      .replaceAll(/"(profile_pic_url[a-z_]*|biography|external_url)":\s*"[^"]*"/g, '"$1":""'),
  );

const call = async (name: string, path: string, query: Record<string, string>) => {
  const url = new URL(path, hikerapiOrigin);
  url.search = new URLSearchParams(query).toString();
  const reply = await fetch(url, {
    headers: { 'x-access-key': accessKey },
    signal: AbortSignal.timeout(30_000),
  });
  const body: unknown = await reply.json().catch(() => null);
  mkdirSync(recordedDir, { recursive: true });
  writeFileSync(
    new URL(`${name}.json`, recordedDir),
    `${JSON.stringify({ status: reply.status, body: masked(body) }, null, 2)}\n`,
  );
  return { status: reply.status, body };
};

const shape = (value: unknown): unknown =>
  Array.isArray(value)
    ? [value.length, value[0] === undefined ? null : shape(value[0])]
    : value !== null && typeof value === 'object'
      ? Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, shape(inner)]))
      : typeof value;

describe.skipIf(!present)('hikerapi live, at most 20 billed requests', () => {
  it('measures profile, following search, following pages, an unknown user and media', async () => {
    const before = await call('balance-before', '/sys/balance', {});
    const profile = await call('profile-public', '/v1/user/by/username', { username: 'natgeo' });
    const pk = String((profile.body as { pk?: string | number }).pk ?? '');
    const hit = await call('search-query', '/g2/user/following/search', {
      user_id: pk,
      query: 'nat',
    });
    const miss = await call('search-miss', '/g2/user/following/search', {
      user_id: pk,
      query: 'zzqqxxno',
    });
    const first = await call('following-first', '/g2/user/following', { user_id: pk });
    const next = (first.body as { next_page_id?: string | null }).next_page_id;
    const second =
      typeof next === 'string'
        ? await call('following-second', '/g2/user/following', { user_id: pk, page_id: next })
        : undefined;
    const unknown = await call('profile-unknown', '/v1/user/by/username', {
      username: 'no_such_user_zzqx_4417',
    });
    const media = await call('medias', '/g2/user/medias', { user_id: pk });
    const after = await call('balance-after', '/sys/balance', {});

    console.log(
      JSON.stringify(
        {
          statuses: [profile, hit, miss, first, second, unknown, media].map((r) => r?.status),
          pkType: typeof (profile.body as { pk?: unknown }).pk,
          firstPage: shape(first.body),
          searchHit: shape(hit.body),
          unknown: shape(unknown.body),
          media: shape(media.body),
          requestsUsed:
            Number((before.body as { requests?: number }).requests) -
            Number((after.body as { requests?: number }).requests),
          rate: (after.body as { rate?: number }).rate,
        },
        null,
        1,
      ),
    );
    expect(profile.status).toBe(200);
  }, 300_000);
});
