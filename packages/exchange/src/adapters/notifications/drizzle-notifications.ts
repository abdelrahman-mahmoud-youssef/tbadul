import { notifications } from '@engagement-exchange/db';
import type { Executor } from '@engagement-exchange/ledger';
import { and, count, desc, eq, isNull, lt } from 'drizzle-orm';
import type {
  Notification,
  NotificationInbox,
  Notifier,
} from '../../ports/notifications/notifier.ts';

export const silentNotifier: Notifier = { notify: () => Promise.resolve() };

export const drizzleNotifier = (db: Executor, now: () => number): Notifier => ({
  notify: async (draft) => {
    await db
      .insert(notifications)
      .values({
        userId: draft.userId,
        kind: draft.kind,
        dedupeKey: draft.key,
        amountMinor: draft.amountMinor ?? null,
        reason: draft.reason ?? null,
        subjectId: draft.subjectId ?? null,
        title: draft.title ?? null,
        createdAt: new Date(now()),
      })
      .onConflictDoNothing({ target: notifications.dedupeKey });
  },
});

export const drizzleInbox = (db: Executor): NotificationInbox => ({
  list: async (userId, limit, before) => {
    const rows = await db
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.userId, userId),
          before === undefined ? undefined : lt(notifications.id, before),
        ),
      )
      .orderBy(desc(notifications.id))
      .limit(limit);
    return rows.map((row): Notification => ({
      id: row.id,
      kind: row.kind,
      amountMinor: row.amountMinor,
      reason: row.reason,
      subjectId: row.subjectId,
      title: row.title,
      createdAt: row.createdAt.getTime(),
      readAt: row.readAt?.getTime() ?? null,
    }));
  },
  unread: async (userId) => {
    const [row] = await db
      .select({ total: count() })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
    return row?.total ?? 0;
  },
  markRead: async (userId, id, at) => {
    const changed = await db
      .update(notifications)
      .set({ readAt: new Date(at) })
      .where(
        and(
          eq(notifications.id, id),
          eq(notifications.userId, userId),
          isNull(notifications.readAt),
        ),
      )
      .returning({ id: notifications.id });
    return changed.length > 0;
  },
  markAllRead: async (userId, at) => {
    const changed = await db
      .update(notifications)
      .set({ readAt: new Date(at) })
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)))
      .returning({ id: notifications.id });
    return changed.length;
  },
});
