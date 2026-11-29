import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { auth_users } from './auth.ts';
import { id, oneOf, timestamptz } from './columns.ts';
import { reservations, taskChecks } from './exchange.ts';

export const strikeReasons = [
  'unfollowed_after_hold',
  'unliked_after_hold',
  'comment_removed_after_hold',
  'admin',
] as const;

export const strikes = pgTable(
  'strikes',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => auth_users.id),
    reservationId: uuid('reservation_id')
      .notNull()
      .references(() => reservations.id),
    reason: text('reason', { enum: strikeReasons }).notNull(),
    taskCheckId: uuid('task_check_id').references(() => taskChecks.id),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (table) => [
    check('strikes_reason_check', oneOf(table.reason, strikeReasons)),
    unique('strikes_reservation_reason_unique').on(table.reservationId, table.reason),
    index('strikes_user_idx').on(table.userId, table.createdAt),
  ],
);

export const withdrawalFreezes = pgTable(
  'withdrawal_freezes',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => auth_users.id),
    reason: text('reason').notNull(),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    liftedAt: timestamptz('lifted_at'),
    liftedBy: uuid('lifted_by').references(() => auth_users.id),
  },
  (table) => [
    uniqueIndex('withdrawal_freezes_one_active')
      .on(table.userId)
      .where(sql`${table.liftedAt} is null`),
  ],
);
