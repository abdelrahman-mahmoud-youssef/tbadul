import { holds } from '@engagement-exchange/db';
import type { Executor } from '@engagement-exchange/ledger';
import type { Hold } from '../../domain/holds/hold.ts';
import type { HoldRepository } from '../../ports/holds/hold-repository.ts';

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
});
