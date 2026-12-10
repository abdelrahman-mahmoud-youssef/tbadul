import { announcementDismissals, announcements } from '@engagement-exchange/db';
import type { Executor } from '@engagement-exchange/ledger';
import { and, desc, eq, isNull } from 'drizzle-orm';
import type { Announcement, Announcements } from '../../ports/announcements/announcements.ts';

type Row = typeof announcements.$inferSelect;

const present = (row: Row): Announcement => ({
  id: row.id,
  body: row.body,
  link:
    row.linkUrl === null || row.linkLabel === null
      ? null
      : { url: row.linkUrl, label: row.linkLabel },
  createdAt: row.createdAt.getTime(),
});

export const drizzleAnnouncements = (db: Executor): Announcements => {
  const liveRows = () =>
    db
      .select()
      .from(announcements)
      .where(isNull(announcements.retiredAt))
      .orderBy(desc(announcements.createdAt))
      .limit(1);

  return {
    live: async () => {
      const [row] = await liveRows();
      return row === undefined ? undefined : present(row);
    },

    shownTo: async (userId) => {
      const [row] = await liveRows();
      if (row === undefined) return undefined;
      const [dismissed] = await db
        .select({ at: announcementDismissals.dismissedAt })
        .from(announcementDismissals)
        .where(
          and(
            eq(announcementDismissals.announcementId, row.id),
            eq(announcementDismissals.userId, userId),
          ),
        );
      return dismissed === undefined ? present(row) : undefined;
    },

    dismiss: async (userId, id, at) => {
      const [known] = await db
        .select({ id: announcements.id })
        .from(announcements)
        .where(eq(announcements.id, id));
      if (known === undefined) return false;
      await db
        .insert(announcementDismissals)
        .values({ announcementId: id, userId, dismissedAt: new Date(at) })
        .onConflictDoNothing();
      return true;
    },

    publish: (draft, at) =>
      db.transaction(async (tx) => {
        const now = new Date(at);
        await tx
          .update(announcements)
          .set({ retiredAt: now })
          .where(isNull(announcements.retiredAt));
        const [row] = await tx
          .insert(announcements)
          .values({
            body: draft.body,
            linkUrl: draft.link?.url ?? null,
            linkLabel: draft.link?.label ?? null,
            createdBy: draft.createdBy,
            createdAt: now,
          })
          .returning();
        if (row === undefined) throw new Error('announcement insert returned no row');
        return present(row);
      }),

    retire: async (at) => {
      await db
        .update(announcements)
        .set({ retiredAt: new Date(at) })
        .where(isNull(announcements.retiredAt));
    },
  };
};
