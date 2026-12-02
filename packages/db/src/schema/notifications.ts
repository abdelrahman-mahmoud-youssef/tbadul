import { sql } from 'drizzle-orm';
import { bigint, check, index, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { auth_users } from './auth.ts';
import { id, oneOf, timestamptz } from './columns.ts';

export const notificationKinds = [
  'reward_released',
  'reward_reversed',
  'task_expired',
  'campaign_completed',
  'campaign_suspended',
  'credit_added',
  'strike_recorded',
  'withdrawals_frozen',
  'payout_settled',
  'payout_failed',
] as const;

export const notifications = pgTable(
  'notifications',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => auth_users.id),
    kind: text('kind', { enum: notificationKinds }).notNull(),
    dedupeKey: text('dedupe_key').notNull(),
    amountMinor: bigint('amount_minor', { mode: 'bigint' }),
    reason: text('reason'),
    subjectId: uuid('subject_id'),
    title: text('title'),
    createdAt: timestamptz('created_at').notNull(),
    readAt: timestamptz('read_at'),
  },
  (table) => [
    check('notifications_kind_check', oneOf(table.kind, notificationKinds)),
    unique('notifications_dedupe_key_unique').on(table.dedupeKey),
    index('notifications_user_idx').on(table.userId, table.id),
    index('notifications_unread_idx')
      .on(table.userId)
      .where(sql`${table.readAt} is null`),
  ],
);
