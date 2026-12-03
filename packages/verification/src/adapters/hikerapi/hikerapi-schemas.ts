import { z } from 'zod';

export const numericId = z
  .union([z.string().regex(/^\d+$/), z.number().int().nonnegative()])
  .transform((value) =>
    typeof value === 'string' ? value : Number.isSafeInteger(value) ? String(value) : undefined,
  );

export const userSchema = z.object({
  pk: numericId,
  username: z.string(),
  is_private: z.boolean(),
  biography: z.string().nullish(),
  follower_count: z.number().int().nonnegative().optional(),
  following_count: z.number().int().nonnegative().optional(),
  media_count: z.number().int().nonnegative().optional(),
});

const listedUser = z.object({
  pk: numericId,
  username: z.string().optional().catch(undefined),
});

export type ListedUser = z.infer<typeof listedUser>;

export const usersPageSchema = z.object({
  response: z.object({ users: z.array(listedUser).default([]) }),
  next_page_id: z.string().nullish(),
});

export const mediaPageSchema = z.object({
  response: z.object({
    items: z
      .array(z.object({ taken_at: z.number().int().optional().catch(undefined) }))
      .default([]),
  }),
});
