import { MockAgent, setGlobalDispatcher, type Interceptable } from 'undici';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { accountId } from '../../domain/account-id.ts';
import { parseHandle } from '../../domain/handle.ts';
import { askFollows } from '../../testing/fake-source.ts';
import { context } from '../../testing/fixtures.ts';
import { createHttpClient } from '../http/http-client.ts';
import { telegramOrigin } from './telegram-client.ts';
import { telegramSource } from './telegram-source.ts';

const agent = new MockAgent();
agent.disableNetConnect();
setGlobalDispatcher(agent);

afterAll(async () => {
  await agent.close();
});

const token = '123:replay-token';
const source = telegramSource({ http: createHttpClient({ headers: () => ({}) }), token });

const handleOf = (value: string) => {
  const parsed = parseHandle('telegram', value);
  if (!parsed.ok) throw new Error(value);
  return parsed.value;
};

const performer = handleOf('performer');
const channel = handleOf('brandchannel');
const performerId = accountId('telegram', '5001', '5001');
const targetId = accountId('telegram', '-1001234', '-1001234');
const json = { 'content-type': 'application/json' };

describe('telegramSource', () => {
  let pool: Interceptable;

  beforeEach(() => {
    pool = agent.get(telegramOrigin);
  });

  const reply = (method: string, status: number, body: unknown) =>
    pool
      .intercept({ path: (path: string) => path.startsWith(`/bot${token}/${method}`) })
      .reply(status, JSON.stringify(body), { headers: json });

  const member = (result: unknown) => {
    reply('getChatMember', 200, { ok: true, result });
    return askFollows(
      source,
      { kind: 'follows', performer, performerId, target: channel, targetId },
      context(),
    );
  };

  it.each([
    [{ status: 'member' }, 'verified'],
    [{ status: 'administrator' }, 'verified'],
    [{ status: 'creator' }, 'verified'],
    [{ status: 'restricted', is_member: true }, 'verified'],
    [{ status: 'restricted', is_member: false }, 'not_following'],
    [{ status: 'left' }, 'not_following'],
    [{ status: 'kicked' }, 'not_following'],
  ] as const)('maps %o to %s with the whole membership read', async (result, outcome) => {
    const answer = await member(result);

    expect(answer).toMatchObject({ outcome, cost: { unit: 'request', amount: 1 } });
    if (outcome === 'not_following') {
      expect(answer).toMatchObject({ evidence: { listExhausted: true } });
    }
  });

  it('never answers a negative on flood control, a missing chat or a server error', async () => {
    reply('getChatMember', 429, {
      ok: false,
      description: 'Too Many Requests',
      parameters: { retry_after: 5 },
    });
    const flooded = await askFollows(
      source,
      { kind: 'follows', performer, performerId, target: channel, targetId },
      context(),
    );
    reply('getChatMember', 400, { ok: false, description: 'Bad Request: chat not found' });
    const missing = await askFollows(
      source,
      { kind: 'follows', performer, performerId, target: channel, targetId },
      context(),
    );
    reply('getChatMember', 502, { ok: false, description: 'Bad Gateway' });
    const broken = await askFollows(
      source,
      { kind: 'follows', performer, performerId, target: channel, targetId },
      context(),
    );

    expect([flooded.outcome, missing.outcome, broken.outcome]).toEqual([
      'source_error',
      'source_error',
      'source_error',
    ]);
  });

  it('refuses to check a performer it knows only by handle', async () => {
    const answer = await askFollows(
      source,
      { kind: 'follows', performer, target: channel, targetId },
      context(),
    );

    expect(answer).toMatchObject({ outcome: 'source_error', error: { kind: 'unsupported' } });
  });

  it('resolves a public channel and tells whether the bot administers it', async () => {
    reply('getChat', 200, { ok: true, result: { id: -1001234, type: 'channel' } });
    reply('getChatAdministrators', 200, {
      ok: true,
      result: [
        { status: 'creator', user: { id: 9 } },
        { status: 'administrator', user: { id: 77 } },
      ],
    });
    reply('getMe', 200, { ok: true, result: { id: 77 } });
    const managed = await source.answer({ kind: 'profile', subject: channel }, context());
    reply('getChat', 200, { ok: true, result: { id: -1001234, type: 'channel' } });
    reply('getChatAdministrators', 200, {
      ok: true,
      result: [{ status: 'creator', user: { id: 9 } }],
    });
    const unmanaged = await source.answer({ kind: 'profile', subject: channel }, context());
    reply('getChat', 400, { ok: false, description: 'Bad Request: chat not found' });
    const missing = await source.answer({ kind: 'profile', subject: channel }, context());

    expect(managed).toMatchObject({
      outcome: 'verified',
      evidence: { accountId: targetId, managedByUs: true },
    });
    expect(unmanaged).toMatchObject({ evidence: { managedByUs: false } });
    expect(missing).toMatchObject({ outcome: 'not_found' });
  });
});
