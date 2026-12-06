import { MockAgent, setGlobalDispatcher, type Interceptable } from 'undici';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { accountId } from '../../domain/account-id.ts';
import { parseHandle } from '../../domain/handle.ts';
import { askFollows } from '../../testing/fake-source.ts';
import { context } from '../../testing/fixtures.ts';
import { createHttpClient } from '../http/http-client.ts';
import { youtubeOrigin } from './youtube-client.ts';
import { youtubeSource } from './youtube-source.ts';

const agent = new MockAgent();
agent.disableNetConnect();
setGlobalDispatcher(agent);

afterAll(async () => {
  await agent.close();
});

const apiKey = 'replay-key';
const source = youtubeSource({ http: createHttpClient({ headers: () => ({}) }), apiKey });

const handleOf = (value: string) => {
  const parsed = parseHandle('youtube', value);
  if (!parsed.ok) throw new Error(value);
  return parsed.value;
};

const performerChannel = 'UCperformer0000000000000';
const brandChannel = 'UCbrand000000000000000aa';
const otherChannel = 'UCother000000000000000aa';
const performer = handleOf('@performer');
const brand = handleOf('@brand');
const json = { 'content-type': 'application/json' };

const failure = (code: number, reason: string) => ({
  error: { code, message: reason, errors: [{ reason, domain: 'youtube.subscription' }] },
});

describe('youtubeSource', () => {
  let pool: Interceptable;
  let paths: string[];

  beforeEach(() => {
    pool = agent.get(youtubeOrigin);
    paths = [];
  });

  const reply = (resource: string, status: number, body: unknown) =>
    pool
      .intercept({
        path: (path: string) => {
          if (!path.startsWith(`/youtube/v3/${resource}`)) return false;
          paths.push(path);
          return true;
        },
      })
      .reply(status, JSON.stringify(body), { headers: json });

  const subscriptions = (items: readonly string[]) => ({
    items: items.map((channelId) => ({ snippet: { resourceId: { channelId } } })),
  });

  const follows = (targets: readonly { id: string; handle: string }[]) =>
    askFollows(
      source,
      {
        kind: 'follows',
        performer,
        performerId: accountId('youtube', performerChannel),
        target: handleOf(`@${targets[0]?.handle ?? 'brand'}`),
        targetId: accountId('youtube', targets[0]?.id ?? brandChannel),
      },
      context(),
    );

  it('reads a channel by handle, with public subscriptions and its counts', async () => {
    reply('channels', 200, {
      items: [
        {
          id: brandChannel,
          snippet: { customUrl: '@brand' },
          statistics: { subscriberCount: '1200', hiddenSubscriberCount: false, videoCount: '14' },
        },
      ],
    });
    reply('subscriptions', 200, { items: [{ id: 'x' }] });

    const answer = await source.answer({ kind: 'profile', subject: brand }, context());

    expect(answer).toEqual({
      outcome: 'verified',
      evidence: {
        accountId: accountId('youtube', brandChannel),
        bio: '',
        isPrivate: false,
        followingVisible: true,
        followerCount: 1200,
        videoCount: 14,
      },
      cost: { unit: 'units', amount: 2 },
    });
    expect(new URL(paths[0] ?? '', youtubeOrigin).searchParams.get('forHandle')).toBe('@brand');
  });

  it('reads a channel URL by id and leaves out a hidden subscriber count', async () => {
    reply('channels', 200, {
      items: [
        {
          id: brandChannel,
          statistics: { subscriberCount: '0', hiddenSubscriberCount: true, videoCount: '0' },
        },
      ],
    });
    reply('subscriptions', 403, failure(403, 'subscriptionForbidden'));

    const answer = await source.answer(
      { kind: 'profile', subject: handleOf(`https://www.youtube.com/channel/${brandChannel}`) },
      context(),
    );

    expect(answer).toMatchObject({
      outcome: 'verified',
      evidence: { followingVisible: false, videoCount: 0 },
    });
    expect(answer.outcome === 'verified' && 'followerCount' in answer.evidence).toBe(false);
    expect(new URL(paths[0] ?? '', youtubeOrigin).searchParams.get('id')).toBe(brandChannel);
  });

  it('answers not_found for a handle with no channel', async () => {
    reply('channels', 200, {});

    await expect(source.answer({ kind: 'profile', subject: brand }, context())).resolves.toEqual({
      outcome: 'not_found',
      cost: { unit: 'units', amount: 1 },
    });
  });

  it('verifies a subscription by channel id with one filtered call', async () => {
    reply('subscriptions', 200, subscriptions([brandChannel]));

    const answer = await follows([{ id: brandChannel, handle: 'brand' }]);
    const query = new URL(paths[0] ?? '', youtubeOrigin).searchParams;

    expect(answer).toMatchObject({ outcome: 'verified', cost: { unit: 'units', amount: 1 } });
    expect(query.get('channelId')).toBe(performerChannel);
    expect(query.get('forChannelId')).toBe(brandChannel);
    expect(query.get('key')).toBe(apiKey);
  });

  it('answers not_following when the filtered list leaves the target out, read to its end', async () => {
    reply('subscriptions', 200, subscriptions([]));

    await expect(follows([{ id: brandChannel, handle: 'brand' }])).resolves.toMatchObject({
      outcome: 'not_following',
      evidence: { listExhausted: true, pagesRead: 1 },
    });
  });

  it('never matches another channel that happens to carry the target handle', async () => {
    reply('subscriptions', 200, subscriptions([otherChannel]));

    await expect(follows([{ id: brandChannel, handle: 'brand' }])).resolves.toMatchObject({
      outcome: 'not_following',
    });
  });

  it.each([
    [403, 'subscriptionForbidden', 'private'],
    [403, 'accountClosed', 'not_found'],
    [403, 'accountSuspended', 'not_found'],
    [404, 'subscriberNotFound', 'not_found'],
  ])('answers %s %s as %s', async (status, reason, outcome) => {
    reply('subscriptions', status, failure(status, reason));

    await expect(follows([{ id: brandChannel, handle: 'brand' }])).resolves.toEqual({
      outcome,
      cost: { unit: 'units', amount: 1 },
    });
  });

  it.each([
    [403, 'quotaExceeded', 'rate_limited'],
    [403, 'rateLimitExceeded', 'rate_limited'],
    [400, 'keyInvalid', 'http'],
    [403, 'forbidden', 'auth'],
    [500, 'backendError', 'http'],
  ])('answers %s %s as a source_error of kind %s', async (status, reason, kind) => {
    reply('subscriptions', status, failure(status, reason));

    const answer = await follows([{ id: brandChannel, handle: 'brand' }]);

    expect(answer).toMatchObject({ outcome: 'source_error', error: { kind } });
    expect(JSON.stringify(answer)).not.toContain(apiKey);
  });

  it('answers a body that does not parse as a parse failure', async () => {
    reply('subscriptions', 200, { items: [{ snippet: {} }] });

    await expect(follows([{ id: brandChannel, handle: 'brand' }])).resolves.toMatchObject({
      outcome: 'source_error',
      error: { kind: 'parse' },
    });
  });

  it('refuses to read without the performer channel id', async () => {
    await expect(
      askFollows(
        source,
        {
          kind: 'follows',
          performer,
          target: brand,
          targetId: accountId('youtube', brandChannel),
        },
        context(),
      ),
    ).resolves.toMatchObject({ outcome: 'source_error', error: { kind: 'unsupported' } });
  });
});
