import { describe, expect, it } from 'vitest';
import { parseHandle } from '../../domain/handle.ts';
import { context } from '../../testing/fixtures.ts';
import { createHttpClient } from '../http/http-client.ts';
import { telegramSource } from './telegram-source.ts';

const keyName = 'TELEGRAM_BOT_TOKEN';
const token = process.env[keyName] ?? '';

console.log(token === '' ? `${keyName} not found` : `${keyName} found`);

describe.skipIf(token === '')('telegram live', () => {
  it('reads a public channel through getMe, getChat and getChatAdministrators', async () => {
    const source = telegramSource({ http: createHttpClient({ headers: () => ({}) }), token });
    const channel = parseHandle('telegram', '@telegram');
    if (!channel.ok) throw new Error('handle');

    const answer = await source.answer({ kind: 'profile', subject: channel.value }, context());

    expect(answer.outcome).toBe('verified');
  }, 60_000);
});
