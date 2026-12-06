import { z } from 'zod';

const count = z
  .string()
  .regex(/^\d+$/)
  .transform((value) => Number(value))
  .pipe(z.number().int().nonnegative());

export const channelsSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.string().min(1),
        snippet: z.object({ customUrl: z.string().optional() }).optional(),
        statistics: z
          .object({
            subscriberCount: count.optional(),
            hiddenSubscriberCount: z.boolean().optional(),
            videoCount: count.optional(),
          })
          .optional(),
      }),
    )
    .default([]),
});

export const subscriptionsSchema = z.object({
  items: z
    .array(
      z.object({
        snippet: z.object({
          resourceId: z.object({ channelId: z.string().min(1) }),
        }),
      }),
    )
    .default([]),
});

export const visibilitySchema = z.object({ items: z.array(z.unknown()).default([]) });
