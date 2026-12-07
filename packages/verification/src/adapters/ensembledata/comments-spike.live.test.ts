import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createHttpClient } from '../http/http-client.ts';
import { ensembledataClient } from './ensembledata-client.ts';
import { usedUnitsSchema } from './ensembledata-schemas.ts';

const token =
  process.env['ENSEMBLEDATA_TOKEN'] ??
  (process.env['ENSEMBLEDATA_TOKENS'] ?? '').split(',')[0]?.trim() ??
  '';
const freeUnitsPerDay = 50;
const headroom = 10;

console.log(`EnsembleData token ${token === '' ? 'not found' : 'found'}`);

const userInfo = z.object({ data: z.object({ user: z.object({ secUid: z.string() }) }) });

const posts = z.object({
  data: z.array(
    z.looseObject({
      aweme_id: z.string(),
      create_time: z.number(),
      is_top: z.number().optional(),
      statistics: z.looseObject({ comment_count: z.number().optional() }).optional(),
    }),
  ),
});

const comments = z.object({
  data: z.looseObject({
    comments: z
      .array(
        z.looseObject({
          cid: z.string().optional(),
          create_time: z.number().optional(),
          digg_count: z.number().optional(),
          user: z.looseObject({}).optional(),
        }),
      )
      .nullish(),
  }),
});

const shapeOf = (value: unknown): unknown => {
  if (Array.isArray(value)) return [value.length === 0 ? 'empty' : shapeOf(value[0])];
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).map((key) => [key, typeof (value as never)[key]]));
  }
  return typeof value;
};

describe.skipIf(token === '')('ensembledata comments spike', () => {
  it('reads the order, paging, page size and author ids of a post comment list', async () => {
    const client = ensembledataClient({
      http: createHttpClient({ headers: () => ({}) }),
      tokens: [token],
    });
    const signal = () => AbortSignal.timeout(30_000);
    const today = new Date().toISOString().slice(0, 10);
    const spent = async () => {
      const reply = await client.read(
        '/customer/get-used-units',
        { date: today },
        usedUnitsSchema,
        signal(),
      );
      if (!reply.read.ok || !('body' in reply.read.value)) throw new Error('used units unread');
      return reply.read.value.body.data.tiktok;
    };

    const before = await spent();
    console.log(`units used today before the spike: ${String(before)}`);
    expect(before + headroom).toBeLessThanOrEqual(freeUnitsPerDay);

    const info = await client.read('/tt/user/info', { username: 'tiktok' }, userInfo, signal());
    if (!info.read.ok || !('body' in info.read.value))
      throw new Error(`user info unread: ${JSON.stringify(info.read)}`);
    const list = await client.read(
      '/tt/user/posts-from-secuid',
      { secUid: info.read.value.body.data.user.secUid, depth: '1' },
      posts,
      signal(),
    );
    if (!list.read.ok || !('body' in list.read.value))
      throw new Error(`posts unread: ${JSON.stringify(list.read)}`);
    const post = list.read.value.body.data
      .filter((entry) => entry.is_top !== 1)
      .sort((a, b) => b.create_time - a.create_time)[0];
    if (post === undefined) throw new Error('no post');
    console.log(
      `post age hours: ${String(Math.round((Date.now() / 1000 - post.create_time) / 3600))}, comment_count: ${String(post.statistics?.comment_count)}`,
    );

    let cursor: string | undefined;
    for (let page = 1; page <= 3; page += 1) {
      const reply = await client.read(
        '/tt/post/comments',
        { aweme_id: post.aweme_id, ...(cursor !== undefined && { cursor }) },
        comments,
        signal(),
      );
      if (!reply.read.ok || !('body' in reply.read.value)) {
        console.log(`page ${String(page)} failed: ${JSON.stringify(reply.read)}`);
        break;
      }
      const { data } = reply.read.value.body;
      const { comments: listed, ...rest } = data;
      const entries = listed ?? [];
      console.log(
        JSON.stringify({
          page,
          unitsCharged: reply.unitsCharged,
          size: entries.length,
          pageFields: shapeOf(rest),
          pageValues: Object.fromEntries(
            Object.entries(rest).filter(([, value]) => typeof value !== 'object'),
          ),
          commentFields: shapeOf(entries[0]),
          userFields: shapeOf(entries[0]?.user),
          createTimes: entries.map((entry) => entry.create_time),
          diggCounts: entries.map((entry) => entry.digg_count),
        }),
      );
      const next = rest['nextCursor'];
      cursor = typeof next === 'number' || typeof next === 'string' ? String(next) : undefined;
      if (cursor === undefined) break;
    }

    console.log(`units used today after the spike: ${String(await spent())}`);
  }, 180_000);
});
