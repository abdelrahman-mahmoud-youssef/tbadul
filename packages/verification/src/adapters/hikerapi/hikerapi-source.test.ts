import { readFileSync } from 'node:fs';
import { MockAgent, setGlobalDispatcher, type Interceptable } from 'undici';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { accountId } from '../../domain/account-id.ts';
import { parseHandle } from '../../domain/handle.ts';
import { askFollows } from '../../testing/fake-source.ts';
import { context } from '../../testing/fixtures.ts';
import { createHttpClient } from '../http/http-client.ts';
import { hikerapiOrigin } from './hikerapi-client.ts';
import { hikerapiSource } from './hikerapi-source.ts';

const agent = new MockAgent();
agent.disableNetConnect();
setGlobalDispatcher(agent);

afterAll(async () => {
  await agent.close();
});

const source = hikerapiSource({
  http: createHttpClient({ headers: () => ({}) }),
  accessKey: 'replay-access-key',
});

const documented = (name: string) =>
  readFileSync(new URL(`./fixtures/documented/${name}`, import.meta.url), 'utf8');

const handleOf = (value: string) => {
  const parsed = parseHandle('instagram', value);
  if (!parsed.ok) throw new Error(value);
  return parsed.value;
};

const performer = handleOf('performer');
const target = handleOf('target');
const performerId = accountId('instagram', '1111', '1111');
const targetId = accountId('instagram', '2222', '2222');
const json = { 'content-type': 'application/json' };

describe('hikerapiSource', () => {
  let pool: Interceptable;

  beforeEach(() => {
    pool = agent.get(hikerapiOrigin);
  });

  const replay = (pathname: string, status: number, body: string, query = {}) =>
    pool
      .intercept({
        path: (path: string) => {
          const url = new URL(path, hikerapiOrigin);
          return (
            url.pathname === pathname &&
            Object.entries(query).every(([key, value]) => url.searchParams.get(key) === value)
          );
        },
        headers: { 'x-access-key': 'replay-access-key' },
      })
      .reply(status, body, { headers: json });

  const follows = (overrides: { performerId?: typeof performerId } = { performerId }) =>
    askFollows(source, { kind: 'follows', performer, target, targetId, ...overrides }, context());

  it('reads a public profile by its numeric id and the latest post when asked', async () => {
    replay('/v1/user/by/username', 200, documented('profile-public.json'), {
      username: 'performer',
    });
    replay('/g2/user/medias', 200, documented('medias.json'), { user_id: '1111' });

    const answer = await source.answer(
      { kind: 'profile', subject: performer, latestPost: true },
      context(),
    );

    expect(answer).toEqual({
      outcome: 'verified',
      evidence: {
        accountId: accountId('instagram', '1111', '1111'),
        bio: 'bio',
        isPrivate: false,
        followerCount: 250,
        followingCount: 3,
        videoCount: 12,
        latestPostAt: 1_764_800_000_000,
      },
      cost: { unit: 'request', amount: 2 },
    });
  });

  it('answers not_found for an unknown username and source_error for a rate limit', async () => {
    replay('/v1/user/by/username', 404, documented('not-found.json'));
    const missing = await source.answer({ kind: 'profile', subject: performer }, context());
    replay('/v1/user/by/username', 429, '{}');
    const limited = await source.answer({ kind: 'profile', subject: performer }, context());

    expect(missing).toEqual({ outcome: 'not_found', cost: { unit: 'request', amount: 1 } });
    expect(limited).toMatchObject({ outcome: 'source_error', error: { httpStatus: 429 } });
  });

  it('verifies a follow from one search hit on the target numeric id', async () => {
    replay('/g2/user/following/search', 200, documented('search-hit.json'), {
      user_id: '1111',
      query: 'target',
    });

    await expect(follows()).resolves.toMatchObject({
      outcome: 'verified',
      cost: { unit: 'request', amount: 1 },
    });
  });

  it('pages the list after a search miss and finds the target under a new handle', async () => {
    replay('/g2/user/following/search', 200, documented('empty.json'));
    replay('/g2/user/following', 200, documented('following-first.json'), { user_id: '1111' });
    replay('/g2/user/following', 200, documented('following-target-renamed.json'), {
      page_id: 'cursor-2',
    });

    await expect(follows()).resolves.toMatchObject({
      outcome: 'verified',
      evidence: { pagesRead: 2 },
      cost: { unit: 'request', amount: 3 },
    });
  });

  it('answers not_following when only the handle matches and the list ends', async () => {
    replay('/g2/user/following/search', 200, documented('following-handle-reused.json'));
    replay('/g2/user/following', 200, documented('following-handle-reused.json'));

    await expect(follows()).resolves.toMatchObject({
      outcome: 'not_following',
      evidence: { listExhausted: true },
    });
  });

  it('never answers a negative from an empty list, a list without ids or a 404', async () => {
    replay('/g2/user/following/search', 200, documented('empty.json'));
    replay('/g2/user/following', 200, documented('empty.json'));
    const empty = await follows();
    replay('/g2/user/following/search', 200, documented('empty.json'));
    replay('/g2/user/following', 200, documented('following-without-id.json'));
    const withoutIds = await follows();
    replay('/g2/user/following/search', 404, documented('not-found.json'));
    replay('/g2/user/following', 404, documented('not-found.json'));
    const missing = await follows();

    expect([empty.outcome, withoutIds.outcome, missing.outcome]).toEqual([
      'source_error',
      'source_error',
      'source_error',
    ]);
  });

  it('answers private for a private performer before reading any list', async () => {
    replay('/v1/user/by/username', 200, documented('profile-private.json'));

    await expect(follows({})).resolves.toEqual({
      outcome: 'private',
      cost: { unit: 'request', amount: 1 },
    });
  });

  it('stops at the page cap without calling the list exhausted', async () => {
    replay('/g2/user/following/search', 200, documented('empty.json'));
    replay('/g2/user/following', 200, documented('following-first.json'));

    const answer = await askFollows(
      source,
      { kind: 'follows', performer, performerId, target, targetId },
      context({ pageCap: 1 }),
    );

    expect(answer).toMatchObject({
      outcome: 'not_following',
      evidence: { pagesRead: 1, listExhausted: false },
    });
  });
});
