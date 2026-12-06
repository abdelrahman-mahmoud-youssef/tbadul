import { z } from 'zod';
import type { PlatformRules } from './rules.ts';

export const youtubeChannelId = /^UC[A-Za-z0-9_-]{22}$/;

const channelUrl = /^(?:https?:\/\/)?(?:[\w-]+\.)*youtube\.com\/channel\/([^/?#]+)/i;
const handleUrl = /^(?:https?:\/\/)?(?:[\w-]+\.)*youtube\.com\/@([^/?#]+)/i;

const handleFrom = (raw: string): string => {
  const channel = channelUrl.exec(raw)?.[1];
  if (channel !== undefined) return channel;
  if (youtubeChannelId.test(raw)) return raw;
  return (handleUrl.exec(raw)?.[1] ?? raw).replace(/^@/, '').toLowerCase();
};

export const youtube: PlatformRules = {
  handle: z
    .string()
    .trim()
    .transform(handleFrom)
    .pipe(
      z.union([
        z.string().regex(youtubeChannelId),
        z
          .string()
          .min(3, { error: 'too_short', abort: true })
          .max(30, 'too_long')
          .regex(/^[a-z0-9._-]+$/, 'characters'),
      ]),
    ),
  contentId: z.string().refine(() => false, { message: 'unsupported' }),
  follows: 'membership',
};
