import { ok, type HttpClient } from '@engagement-exchange/verification';
import { describe, expect, it } from 'vitest';
import { telegramBot } from './telegram-bot.ts';

const replying = (status: number, body: unknown) => {
  const urls: URL[] = [];
  const http: HttpClient = {
    get: (url) => {
      urls.push(new URL(url));
      return Promise.resolve(ok({ status, headers: new Headers(), text: JSON.stringify(body) }));
    },
    postJson: () => Promise.reject(new Error('not used')),
  };
  return { http, urls };
};

describe('telegram bot', () => {
  it('long-polls from the stored offset and returns each update raw', async () => {
    const { http, urls } = replying(200, {
      ok: true,
      result: [
        { update_id: 7, message: { text: 'hi' } },
        { update_id: 8, edited_message: {} },
      ],
    });

    const read = await telegramBot({ token: 'secret', timeoutMs: 1000, http }).getUpdates(7, 25);

    expect(read).toEqual({
      ok: true,
      updates: [
        { update_id: 7, message: { text: 'hi' } },
        { update_id: 8, edited_message: {} },
      ],
    });
    expect(urls[0]?.pathname).toBe('/botsecret/getUpdates');
    expect(Object.fromEntries(urls[0]?.searchParams ?? [])).toEqual({
      offset: '7',
      timeout: '25',
      allowed_updates: '["message"]',
    });
  });

  it('reports a conflicting poller or webhook as an error without the request URL', async () => {
    const { http } = replying(409, {
      ok: false,
      error_code: 409,
      description: 'Conflict: terminated by other getUpdates request',
    });

    const read = await telegramBot({ token: 'secret', timeoutMs: 1000, http }).getUpdates(0, 25);

    expect(read.ok).toBe(false);
    expect(JSON.stringify(read)).not.toContain('secret');
  });

  it('reports flood control as rate limited', async () => {
    const { http } = replying(429, {
      ok: false,
      error_code: 429,
      description: 'Too Many Requests',
      parameters: { retry_after: 3 },
    });

    const read = await telegramBot({ token: 'secret', timeoutMs: 1000, http }).getUpdates(0, 25);

    expect(read).toMatchObject({ ok: false, error: { kind: 'rate_limited' } });
  });

  it('sends a reply to the private chat and reports whether Telegram took it', async () => {
    const { http, urls } = replying(200, { ok: true, result: { message_id: 1 } });

    const sent = await telegramBot({ token: 'secret', timeoutMs: 1000, http }).sendMessage(
      42,
      'مرحبا',
    );

    expect(sent).toBe(true);
    expect(urls[0]?.searchParams.get('chat_id')).toBe('42');
    expect(urls[0]?.searchParams.get('text')).toBe('مرحبا');
  });
});
