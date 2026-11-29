import { strikes, withdrawalFreezes } from '@engagement-exchange/db';
import type { Executor } from '@engagement-exchange/ledger';
import { and, count, desc, eq, gte, isNull, sql } from 'drizzle-orm';
import type { TrustStore } from '../../ports/trust/trust-store.ts';

export const drizzleTrustStore = (db: Executor): TrustStore => ({
  lockUser: async (userId) => {
    await db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`${userId}:trust`}, 0))`);
  },

  recordStrike: async (strike) => {
    const inserted = await db
      .insert(strikes)
      .values({
        userId: strike.userId,
        reservationId: strike.reservationId,
        reason: strike.reason,
        taskCheckId: strike.taskCheckId,
        createdAt: new Date(strike.at),
      })
      .onConflictDoNothing()
      .returning({ id: strikes.id });
    return inserted.length === 1;
  },

  strikesSince: async (userId, since) => {
    const [row] = await db
      .select({ total: count() })
      .from(strikes)
      .where(and(eq(strikes.userId, userId), gte(strikes.createdAt, new Date(since))));
    return row?.total ?? 0;
  },

  freeze: async (userId, reason, at) => {
    const inserted = await db
      .insert(withdrawalFreezes)
      .values({ userId, reason, createdAt: new Date(at) })
      .onConflictDoNothing()
      .returning({ id: withdrawalFreezes.id });
    return inserted.length === 1;
  },

  lift: async (userId, liftedBy, at) => {
    const lifted = await db
      .update(withdrawalFreezes)
      .set({ liftedAt: new Date(at), liftedBy })
      .where(and(eq(withdrawalFreezes.userId, userId), isNull(withdrawalFreezes.liftedAt)))
      .returning({ id: withdrawalFreezes.id });
    return lifted.length === 1;
  },

  strikes: async (userId) =>
    (
      await db
        .select()
        .from(strikes)
        .where(eq(strikes.userId, userId))
        .orderBy(desc(strikes.createdAt))
    ).map((row) => ({ id: row.id, reason: row.reason, at: row.createdAt.getTime() })),

  activeFreeze: async (userId) => {
    const [row] = await db
      .select()
      .from(withdrawalFreezes)
      .where(and(eq(withdrawalFreezes.userId, userId), isNull(withdrawalFreezes.liftedAt)));
    return row === undefined
      ? undefined
      : { id: row.id, reason: row.reason, at: row.createdAt.getTime() };
  },
});
