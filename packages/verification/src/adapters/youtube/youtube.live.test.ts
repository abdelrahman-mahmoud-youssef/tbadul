import { describe, expect, it } from 'vitest';
import { parseHandle } from '../../domain/handle.ts';
import { context } from '../../testing/fixtures.ts';
import { createHttpClient } from '../http/http-client.ts';
import { youtubeSource } from './youtube-source.ts';

const keyName = 'YOUTUBE_API_KEY';
const apiKey = process.env[keyName] ?? '';

console.log(apiKey === '' ? `${keyName} not found` : `${keyName} found`);

describe.skipIf(apiKey === '')('youtube live', () => {
  it('reads a public channel by handle through channels.list and subscriptions.list', async () => {
    const source = youtubeSource({ http: createHttpClient({ headers: () => ({}) }), apiKey });
    const channel = parseHandle('youtube', '@YouTube');
    if (!channel.ok) throw new Error('handle');

    const answer = await source.answer({ kind: 'profile', subject: channel.value }, context());

    expect(answer.outcome).toBe('verified');
  }, 60_000);
});
