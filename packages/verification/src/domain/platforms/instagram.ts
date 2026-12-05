import { z } from 'zod';
import type { PlatformRules } from './rules.ts';

const profileUrl = /^(?:https?:\/\/)?(?:[\w-]+\.)*instagram\.com\/([^/?#]+)/i;
const postUrl = /instagram\.com\/(?:[^/]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i;
const unsupportedLink = /instagram\.com\/(?:stories|s)\/|(?:^|\/\/)instagr\.am\//i;

const handleFrom = (raw: string): string =>
  (profileUrl.exec(raw)?.[1] ?? raw).replace(/^@/, '').toLowerCase();

const contentIdFrom = (raw: string, ctx: z.RefinementCtx): string => {
  if (unsupportedLink.test(raw)) {
    ctx.addIssue({ code: 'custom', message: 'short_link_unsupported' });
    return z.NEVER;
  }
  return postUrl.exec(raw)?.[1] ?? raw;
};

export const instagram: PlatformRules = {
  handle: z
    .string()
    .trim()
    .transform(handleFrom)
    .pipe(
      z
        .string()
        .min(1, { error: 'empty', abort: true })
        .max(30, 'too_long')
        .regex(/^[a-z0-9_.]+$/, 'characters'),
    ),
  contentId: z
    .string()
    .trim()
    .transform(contentIdFrom)
    .pipe(z.string().regex(/^[A-Za-z0-9_-]+$/, 'characters')),
  follows: 'list',
};
