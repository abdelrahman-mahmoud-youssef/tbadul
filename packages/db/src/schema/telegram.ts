import { sql } from 'drizzle-orm';
import { bigint, check, index, integer, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { auth_users } from './auth.ts';
import { id, timestamptz } from './columns.ts';

export const telegramLinkCodes = pgTable(
  'telegram_link_codes',
  {
    id: id(),
    code: text('code').notNull().unique(),
    userId: uuid('user_id')
      .notNull()
      .references(() => auth_users.id),
    createdAt: timestamptz('created_at').notNull(),
    expiresAt: timestamptz('expires_at').notNull(),
    usedAt: timestamptz('used_at'),
    telegramUserId: text('telegram_user_id'),
  },
  (table) => [
    check(
      'telegram_link_codes_used_check',
      sql`(${table.usedAt} is null) = (${table.telegramUserId} is null)`,
    ),
    index('telegram_link_codes_user_idx').on(table.userId),
  ],
);

export const telegramPollOffsets = pgTable(
  'telegram_poll_offsets',
  {
    id: integer('id').primaryKey(),
    nextOffset: bigint('next_offset', { mode: 'number' }).notNull(),
    updatedAt: timestamptz('updated_at').notNull().defaultNow(),
  },
  (table) => [check('telegram_poll_offsets_single_row', sql`${table.id} = 1`)],
);
