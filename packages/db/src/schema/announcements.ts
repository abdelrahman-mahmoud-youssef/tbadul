import { sql } from 'drizzle-orm';
import { check, index, pgTable, primaryKey, text, uuid } from 'drizzle-orm/pg-core';
import { auth_users } from './auth.ts';
import { id, timestamptz } from './columns.ts';

export const announcements = pgTable(
  'announcements',
  {
    id: id(),
    body: text('body').notNull(),
    linkUrl: text('link_url'),
    linkLabel: text('link_label'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => auth_users.id),
    createdAt: timestamptz('created_at').notNull(),
    retiredAt: timestamptz('retired_at'),
  },
  (table) => [
    check('announcements_body_check', sql`char_length(${table.body}) between 1 and 280`),
    check(
      'announcements_link_check',
      sql`(${table.linkUrl} is null) = (${table.linkLabel} is null)`,
    ),
    index('announcements_live_idx')
      .on(table.createdAt)
      .where(sql`${table.retiredAt} is null`),
  ],
);

export const announcementDismissals = pgTable(
  'announcement_dismissals',
  {
    announcementId: uuid('announcement_id')
      .notNull()
      .references(() => announcements.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => auth_users.id),
    dismissedAt: timestamptz('dismissed_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.announcementId, table.userId] })],
);
