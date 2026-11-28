import { z } from 'zod';

export const currency = z.enum(['EGP']);
export type Currency = z.infer<typeof currency>;

export const minorAmount = z.string().regex(/^\d{1,18}$/);

export const moneyJson = z.object({ amountMinor: minorAmount, currency });
export type MoneyJson = z.infer<typeof moneyJson>;

export const cursorPage = z.object({
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type CursorPage = z.infer<typeof cursorPage>;

export const pageOf = <Item extends z.ZodType>(item: Item) =>
  z.object({ items: z.array(item), nextCursor: z.uuid().optional() });
