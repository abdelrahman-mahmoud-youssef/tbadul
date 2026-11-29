import { campaignTargets, holds } from '@engagement-exchange/db';
import type { Executor } from '@engagement-exchange/ledger';
import { and, eq, isNotNull, lt, lte, or, sql } from 'drizzle-orm';
import type { Hold } from '../../domain/holds/hold.ts';
import type {
  HoldReader,
  HoldRepository,
  VersionedHold,
} from '../../ports/holds/hold-repository.ts';

type HoldRow = typeof holds.$inferSelect;

const instant = (value: Date | null): number | null => (value === null ? null : value.getTime());

const date = (value: number | null): Date | null => (value === null ? null : new Date(value));

export const holdOf = (row: HoldRow, kind: Hold['kind']): Hold => ({
  id: row.id,
  reservationId: row.reservationId,
  userId: row.userId,
  campaignId: row.campaignId,
  targetId: row.targetId,
  kind,
  performerPlatformAccountId: row.performerPlatformAccountId,
  rewardMinor: row.rewardMinor,
  feeMinor: row.feeMinor,
  state: row.state,
  startsAt: row.startsAt.getTime(),
  endsAt: row.endsAt.getTime(),
  plannedChecks: row.plannedChecks.map((at) => at.getTime()),
  nextCheckAt: row.nextCheckAt.getTime(),
  checksDone: row.checksDone,
  blockedReason: row.blockedReason === 'private' ? 'private' : null,
  extendedUntil: instant(row.extendedUntil),
  resolvedAt: instant(row.resolvedAt),
  resolutionReason: row.resolutionReason,
});

const versioned = (row: { hold: HoldRow; kind: Hold['kind'] }): VersionedHold => ({
  hold: holdOf(row.hold, row.kind),
  version: row.hold.version,
});

const withKind = (db: Executor) =>
  db
    .select({ hold: holds, kind: campaignTargets.kind })
    .from(holds)
    .innerJoin(campaignTargets, eq(campaignTargets.id, holds.targetId));

export const drizzleHoldReader = (db: Executor): HoldReader => ({
  duePerformers: async (now, limit) => {
    const at = new Date(now);
    const rows = await db
      .selectDistinct({ performer: holds.performerPlatformAccountId })
      .from(holds)
      .where(
        or(
          and(eq(holds.state, 'holding'), lte(holds.nextCheckAt, at)),
          and(eq(holds.state, 'released'), lte(holds.spotCheckAt, at)),
        ),
      )
      .limit(limit);
    return rows.map((row) => row.performer);
  },

  batchOf: async (performer, now, until) => {
    const at = new Date(now);
    const [holding, spot] = await Promise.all([
      withKind(db).where(
        and(
          eq(holds.performerPlatformAccountId, performer),
          eq(holds.state, 'holding'),
          or(
            lte(holds.nextCheckAt, at),
            and(lte(holds.nextCheckAt, new Date(until)), lt(holds.nextCheckAt, holds.endsAt)),
          ),
        ),
      ),
      withKind(db).where(
        and(
          eq(holds.performerPlatformAccountId, performer),
          eq(holds.state, 'released'),
          isNotNull(holds.spotCheckAt),
          lte(holds.spotCheckAt, at),
        ),
      ),
    ]);
    return {
      holding: holding.map(versioned),
      spot: spot.map((row) => ({
        ...versioned(row),
        spotCheckAt: row.hold.spotCheckAt?.getTime() ?? now,
      })),
    };
  },
});

export const drizzleHoldRepository = (db: Executor): HoldRepository => ({
  insert: async (hold) => {
    const [row] = await db
      .insert(holds)
      .values({
        reservationId: hold.reservationId,
        userId: hold.userId,
        campaignId: hold.campaignId,
        targetId: hold.targetId,
        performerPlatformAccountId: hold.performerPlatformAccountId,
        rewardMinor: hold.rewardMinor,
        feeMinor: hold.feeMinor,
        state: hold.state,
        startsAt: new Date(hold.startsAt),
        endsAt: new Date(hold.endsAt),
        plannedChecks: hold.plannedChecks.map((at) => new Date(at)),
        nextCheckAt: new Date(hold.nextCheckAt),
        checksDone: hold.checksDone,
        blockedReason: hold.blockedReason,
        extendedUntil: date(hold.extendedUntil),
      })
      .returning();
    if (row === undefined) throw new Error('hold not stored');
    return holdOf(row, hold.kind);
  },

  lock: async (id) => {
    const [row] = await withKind(db).where(eq(holds.id, id)).for('update', { of: holds });
    return row === undefined ? undefined : versioned(row);
  },

  save: async (hold, version) => {
    const updated = await db
      .update(holds)
      .set({
        state: hold.state,
        nextCheckAt: new Date(hold.nextCheckAt),
        checksDone: hold.checksDone,
        blockedReason: hold.blockedReason,
        extendedUntil: date(hold.extendedUntil),
        resolvedAt: date(hold.resolvedAt),
        resolutionReason: hold.resolutionReason,
        version: sql`${holds.version} + 1`,
      })
      .where(and(eq(holds.id, hold.id), eq(holds.version, version)))
      .returning({ id: holds.id });
    if (updated.length !== 1) throw new Error(`hold ${hold.id} changed underneath`);
  },

  scheduleSpot: async (id, at) => {
    await db
      .update(holds)
      .set({ spotCheckAt: date(at) })
      .where(eq(holds.id, id));
  },
});
