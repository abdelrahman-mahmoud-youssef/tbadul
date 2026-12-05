import { z } from 'zod';
import type { PlatformRules } from './rules.ts';

const publicLink = /^(?:https?:\/\/)?(?:www\.)?(?:t|telegram)\.me\/([^/?#]+)/i;
const privateLink = /(?:t|telegram)\.me\/(?:\+|joinchat\/)/i;

const handleFrom = (raw: string, ctx: z.RefinementCtx): string => {
  if (privateLink.test(raw)) {
    ctx.addIssue({ code: 'custom', message: 'private_link_unsupported' });
    return z.NEVER;
  }
  return (publicLink.exec(raw)?.[1] ?? raw).replace(/^@/, '').toLowerCase();
};

export const telegram: PlatformRules = {
  handle: z
    .string()
    .trim()
    .transform(handleFrom)
    .pipe(
      z
        .string()
        .min(5, { error: 'too_short', abort: true })
        .max(32, 'too_long')
        .regex(/^[a-z0-9_]+$/, 'characters'),
    ),
  contentId: z.string().refine(() => false, { message: 'unsupported' }),
  follows: 'membership',
};
