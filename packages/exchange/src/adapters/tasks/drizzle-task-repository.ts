import {
  campaigns,
  campaignTargets,
  holds,
  linkedAccounts,
  platformAccounts,
  reservations,
  taskChecks,
  taskExclusions,
} from '@engagement-exchange/db';
import type { Executor } from '@engagement-exchange/ledger';
import { and, count, desc, eq, gte, inArray, isNull, lt, lte, ne, sql } from 'drizzle-orm';
import type { Reservation, TaskTarget } from '../../domain/tasks/reservation.ts';
import type { ReservationView, TaskReader, TaskStore } from '../../ports/tasks/task-repository.ts';

const instant = (value: Date | null): number | null => (value === null ? null : value.getTime());

const failedSubmits = sql<number>`(
  select count(*) from ${taskChecks}
  where ${taskChecks.reservationId} = ${reservations.id}
    and ${taskChecks.purpose} = 'submit'
    and ${taskChecks.outcome} <> 'verified'
)::int`;

const reservationColumns = {
  id: reservations.id,
  targetId: reservations.targetId,
  userId: reservations.userId,
  linkedAccountId: reservations.linkedAccountId,
  performerPlatformAccountId: reservations.performerPlatformAccountId,
  state: reservations.state,
  reservedAt: reservations.reservedAt,
  expiresAt: reservations.expiresAt,
  nextSubmitAt: reservations.nextSubmitAt,
  reversalReason: reservations.reversalReason,
  version: reservations.version,
  failedSubmits,
};

type ReservationRow = Omit<Reservation, 'reservedAt' | 'expiresAt' | 'nextSubmitAt'> & {
  readonly reservedAt: Date;
  readonly expiresAt: Date;
  readonly nextSubmitAt: Date | null;
};

const reservationOf = (row: ReservationRow): Reservation => ({
  ...row,
  reservedAt: row.reservedAt.getTime(),
  expiresAt: row.expiresAt.getTime(),
  nextSubmitAt: instant(row.nextSubmitAt),
});

const targetColumns = {
  targetId: campaignTargets.id,
  campaignId: campaignTargets.campaignId,
  campaignState: campaigns.state,
  advertiserUserId: campaigns.advertiserUserId,
  kind: campaignTargets.kind,
  platform: campaignTargets.platform,
  currency: campaigns.currency,
  accountId: platformAccounts.id,
  accountExternalId: platformAccounts.externalId,
  accountNumericId: platformAccounts.numericId,
  accountHandle: platformAccounts.handle,
  contentId: campaignTargets.contentId,
  contentUrl: campaignTargets.contentUrl,
  rewardMinor: campaignTargets.rewardMinor,
  feeMinor: campaignTargets.feeMinor,
  slotsTotal: campaignTargets.slotsTotal,
  slotsTaken: campaignTargets.slotsTaken,
};

interface TargetRow {
  readonly targetId: string;
  readonly campaignId: string;
  readonly campaignState: TaskTarget['campaignState'];
  readonly advertiserUserId: string;
  readonly kind: TaskTarget['kind'];
  readonly platform: TaskTarget['platform'];
  readonly currency: TaskTarget['currency'];
  readonly accountId: string | null;
  readonly accountExternalId: string | null;
  readonly accountNumericId: string | null;
  readonly accountHandle: string | null;
  readonly contentId: string | null;
  readonly contentUrl: string | null;
  readonly rewardMinor: bigint;
  readonly feeMinor: bigint;
  readonly slotsTotal: number;
  readonly slotsTaken: number;
}

const targetOf = (row: TargetRow): TaskTarget => ({
  id: row.targetId,
  campaignId: row.campaignId,
  campaignState: row.campaignState,
  advertiserUserId: row.advertiserUserId,
  kind: row.kind,
  platform: row.platform,
  currency: row.currency,
  account:
    row.accountId === null || row.accountExternalId === null
      ? null
      : {
          platformAccountId: row.accountId,
          externalId: row.accountExternalId,
          numericId: row.accountNumericId,
          handle: row.accountHandle,
        },
  contentId: row.contentId,
  contentUrl: row.contentUrl,
  rewardMinor: row.rewardMinor,
  feeMinor: row.feeMinor,
  slotsOpen: row.slotsTotal - row.slotsTaken,
});

const liveStates = ['reserved', 'held', 'released'] as const;

export const drizzleTaskReader = (db: Executor): TaskReader => {
  const targets = () =>
    db
      .select(targetColumns)
      .from(campaignTargets)
      .innerJoin(campaigns, eq(campaigns.id, campaignTargets.campaignId))
      .leftJoin(platformAccounts, eq(platformAccounts.id, campaignTargets.targetAccountId));

  const views = (where: ReturnType<typeof and>, limit: number) =>
    db
      .select({
        reservation: reservationColumns,
        target: targetColumns,
        holdState: holds.state,
        holdEndsAt: holds.endsAt,
        holdReason: holds.resolutionReason,
      })
      .from(reservations)
      .innerJoin(campaignTargets, eq(campaignTargets.id, reservations.targetId))
      .innerJoin(campaigns, eq(campaigns.id, campaignTargets.campaignId))
      .leftJoin(platformAccounts, eq(platformAccounts.id, campaignTargets.targetAccountId))
      .leftJoin(holds, eq(holds.reservationId, reservations.id))
      .where(where)
      .orderBy(desc(reservations.id))
      .limit(limit);

  const viewOf = (row: Awaited<ReturnType<typeof views>>[number]): ReservationView => ({
    ...reservationOf(row.reservation),
    target: targetOf(row.target),
    hold:
      row.holdState === null || row.holdEndsAt === null
        ? null
        : {
            state: row.holdState,
            endsAt: row.holdEndsAt.getTime(),
            resolutionReason: row.holdReason,
          },
  });

  const callerAccounts = (userId: string) =>
    db
      .select({ platformAccountId: linkedAccounts.platformAccountId })
      .from(linkedAccounts)
      .where(and(eq(linkedAccounts.userId, userId), eq(linkedAccounts.status, 'active')));

  return {
    feed: async ({ userId, kind, platform, sort, limit, now }) => {
      const day = Math.floor(now / 86_400_000);
      const rows = await targets()
        .where(
          and(
            eq(campaigns.state, 'active'),
            lt(campaignTargets.slotsTaken, campaignTargets.slotsTotal),
            inArray(campaignTargets.kind, kind === undefined ? ['follow', 'like'] : [kind]),
            platform === undefined ? undefined : eq(campaignTargets.platform, platform),
            ne(campaigns.advertiserUserId, userId),
            sql`${campaignTargets.platform} in (
              select ${linkedAccounts.platform} from ${linkedAccounts}
              where ${linkedAccounts.userId} = ${userId} and ${linkedAccounts.status} = 'active'
                and ${linkedAccounts.hiddenAt} is null
            )`,
            sql`(${campaignTargets.targetAccountId} is null or ${campaignTargets.targetAccountId} not in (
              select ${linkedAccounts.platformAccountId} from ${linkedAccounts}
              where ${linkedAccounts.userId} = ${userId} and ${linkedAccounts.status} = 'active'
            ))`,
            sql`not exists (
              select 1 from ${reservations}
              where ${reservations.targetId} = ${campaignTargets.id}
                and ${reservations.userId} = ${userId}
                and ${reservations.state} in ('reserved', 'held', 'released')
            )`,
            sql`not exists (
              select 1 from ${taskExclusions}
              join ${linkedAccounts}
                on ${linkedAccounts.platformAccountId} = ${taskExclusions.platformAccountId}
              where ${taskExclusions.targetId} = ${campaignTargets.id}
                and ${linkedAccounts.userId} = ${userId}
                and ${linkedAccounts.status} = 'active'
            )`,
          ),
        )
        .orderBy(
          ...(sort === 'reward' ? [desc(campaignTargets.rewardMinor)] : []),
          sql`${campaignTargets.slotsTaken}::float8 / ${campaignTargets.slotsTotal}`,
          sql`md5(${userId}::text || ${campaignTargets.id}::text || ${String(day)})`,
        )
        .limit(limit);
      return rows.map(targetOf);
    },

    target: async (id) => {
      const [row] = await targets().where(eq(campaignTargets.id, id));
      return row === undefined ? undefined : targetOf(row);
    },

    performer: async (userId, ref) => {
      const [row] = await db
        .select({
          linkedAccountId: linkedAccounts.id,
          userId: linkedAccounts.userId,
          platform: linkedAccounts.platform,
          platformAccountId: platformAccounts.id,
          externalId: platformAccounts.externalId,
          numericId: platformAccounts.numericId,
          handle: platformAccounts.handle,
          followingVisible: platformAccounts.followingVisible,
          likesVisible: platformAccounts.likesVisible,
          followingCount: platformAccounts.followingCount,
        })
        .from(linkedAccounts)
        .innerJoin(platformAccounts, eq(platformAccounts.id, linkedAccounts.platformAccountId))
        .where(
          and(
            'claimId' in ref
              ? and(eq(linkedAccounts.claimId, ref.claimId), isNull(linkedAccounts.hiddenAt))
              : eq(linkedAccounts.id, ref.linkedAccountId),
            eq(linkedAccounts.userId, userId),
            eq(linkedAccounts.status, 'active'),
          ),
        );
      return row;
    },

    platformAccountsOf: async (userId) =>
      (await callerAccounts(userId)).map((row) => row.platformAccountId),

    completedSince: async (platformAccountId, since) => {
      const [row] = await db
        .select({ total: count() })
        .from(holds)
        .where(
          and(
            eq(holds.performerPlatformAccountId, platformAccountId),
            gte(holds.startsAt, new Date(since)),
          ),
        );
      return row?.total ?? 0;
    },

    reversalsSince: async (userId, since) => {
      const [row] = await db
        .select({
          resolved: count(),
          reversed: sql<number>`count(*) filter (where ${holds.state} = 'reversed')::int`,
        })
        .from(holds)
        .where(
          and(
            eq(holds.userId, userId),
            inArray(holds.state, ['released', 'reversed']),
            gte(holds.resolvedAt, new Date(since)),
          ),
        );
      return { resolved: row?.resolved ?? 0, reversed: row?.reversed ?? 0 };
    },

    reservation: async (id) => {
      const [row] = await views(eq(reservations.id, id), 1);
      return row === undefined ? undefined : viewOf(row);
    },

    reservations: async ({ userId, state, limit, before }) =>
      (
        await views(
          and(
            eq(reservations.userId, userId),
            state === undefined ? undefined : eq(reservations.state, state),
            before === undefined ? undefined : lt(reservations.id, before),
          ),
          limit,
        )
      ).map(viewOf),
  };
};

export const drizzleTaskStore = (db: Executor): TaskStore => {
  const reload = async (id: string, locking: boolean): Promise<Reservation | undefined> => {
    const query = db.select(reservationColumns).from(reservations).where(eq(reservations.id, id));
    const [row] = await (locking ? query.for('update', { of: reservations }) : query);
    return row === undefined ? undefined : reservationOf(row);
  };

  const transition = async (
    reservation: Reservation,
    changes: Partial<typeof reservations.$inferInsert>,
  ): Promise<Reservation> => {
    const updated = await db
      .update(reservations)
      .set({ ...changes, version: reservation.version + 1 })
      .where(
        and(eq(reservations.id, reservation.id), eq(reservations.version, reservation.version)),
      )
      .returning({ id: reservations.id });
    if (updated.length === 0) throw new Error('reservation changed concurrently');
    const stored = await reload(reservation.id, false);
    if (stored === undefined) throw new Error('reservation missing');
    return stored;
  };

  const giveBack = (targetId: string, slots: number) =>
    db
      .update(campaignTargets)
      .set({ slotsTaken: sql`${campaignTargets.slotsTaken} - ${slots}` })
      .where(eq(campaignTargets.id, targetId));

  return {
    lockUser: async (userId) => {
      await db.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`${userId}:reserve`}, 0))`,
      );
    },

    openCount: async (userId) => {
      const [row] = await db
        .select({ total: count() })
        .from(reservations)
        .where(and(eq(reservations.userId, userId), eq(reservations.state, 'reserved')));
      return row?.total ?? 0;
    },

    hasLive: async (userId, targetId) => {
      const [row] = await db
        .select({ id: reservations.id })
        .from(reservations)
        .where(
          and(
            eq(reservations.userId, userId),
            eq(reservations.targetId, targetId),
            inArray(reservations.state, [...liveStates]),
          ),
        )
        .limit(1);
      return row !== undefined;
    },

    expireOverdue: async (targetId, now) => {
      const expired = await db
        .update(reservations)
        .set({ state: 'expired', version: sql`${reservations.version} + 1` })
        .where(
          and(
            eq(reservations.targetId, targetId),
            eq(reservations.state, 'reserved'),
            lte(reservations.expiresAt, new Date(now)),
          ),
        )
        .returning({ id: reservations.id });
      if (expired.length > 0) await giveBack(targetId, expired.length);
    },

    lockCampaign: async (campaignId) => {
      const [row] = await db
        .select({ state: campaigns.state })
        .from(campaigns)
        .where(eq(campaigns.id, campaignId))
        .for('share');
      return row?.state;
    },

    takeSlot: async (targetId) => {
      const taken = await db
        .update(campaignTargets)
        .set({ slotsTaken: sql`${campaignTargets.slotsTaken} + 1` })
        .where(
          and(
            eq(campaignTargets.id, targetId),
            lt(campaignTargets.slotsTaken, campaignTargets.slotsTotal),
          ),
        )
        .returning({ id: campaignTargets.id });
      return taken.length === 1;
    },

    insert: async (draft) => {
      const [row] = await db
        .insert(reservations)
        .values({
          targetId: draft.targetId,
          userId: draft.userId,
          linkedAccountId: draft.linkedAccountId,
          performerPlatformAccountId: draft.performerPlatformAccountId,
          state: 'reserved',
          reservedAt: new Date(draft.reservedAt),
          expiresAt: new Date(draft.expiresAt),
        })
        .returning({ id: reservations.id });
      const stored = row === undefined ? undefined : await reload(row.id, false);
      if (stored === undefined) throw new Error('reservation not stored');
      return stored;
    },

    exclude: async (targetId, platformAccountId, at) => {
      await db
        .insert(taskExclusions)
        .values({ targetId, platformAccountId, reason: 'already_following', at: new Date(at) })
        .onConflictDoNothing();
    },

    lock: (id) => reload(id, true),

    markHeld: (reservation) => transition(reservation, { state: 'held' }),

    defer: (reservation, nextSubmitAt) =>
      transition(reservation, { nextSubmitAt: new Date(nextSubmitAt) }),

    release: async (reservation, state) => {
      const released = await transition(reservation, { state });
      await giveBack(reservation.targetId, 1);
      return released;
    },

    settle: async (reservation, settlement) => {
      if (settlement.state === 'released') return transition(reservation, { state: 'released' });
      const reversed = await transition(reservation, {
        state: 'reversed',
        reversalReason: settlement.reason,
      });
      await giveBack(reservation.targetId, 1);
      return reversed;
    },

    recordCheck: async (check) => {
      const [row] = await db
        .insert(taskChecks)
        .values({ ...check, checkedAt: new Date(check.checkedAt) })
        .returning({ id: taskChecks.id });
      if (row === undefined) throw new Error('task check not stored');
      return row.id;
    },

    sweepExpired: async (now, limit) => {
      const due = await db
        .select({
          id: reservations.id,
          targetId: reservations.targetId,
          userId: reservations.userId,
        })
        .from(reservations)
        .where(and(eq(reservations.state, 'reserved'), lte(reservations.expiresAt, new Date(now))))
        .limit(limit)
        .for('update', { skipLocked: true });
      if (due.length === 0) return [];
      await db
        .update(reservations)
        .set({ state: 'expired', version: sql`${reservations.version} + 1` })
        .where(
          inArray(
            reservations.id,
            due.map((row) => row.id),
          ),
        );
      const perTarget = new Map<string, number>();
      for (const { targetId } of due) perTarget.set(targetId, (perTarget.get(targetId) ?? 0) + 1);
      for (const [targetId, slots] of [...perTarget].sort(([a], [b]) => a.localeCompare(b))) {
        await giveBack(targetId, slots);
      }
      return due.map(({ id, userId }) => ({ id, userId }));
    },
  };
};

export const drizzleOpenTaskWork = (db: Executor) => ({
  exists: async (claimId: string): Promise<boolean> => {
    const [row] = await db
      .select({ id: reservations.id })
      .from(reservations)
      .innerJoin(linkedAccounts, eq(linkedAccounts.id, reservations.linkedAccountId))
      .leftJoin(holds, eq(holds.reservationId, reservations.id))
      .where(
        and(
          eq(linkedAccounts.claimId, claimId),
          sql`(${reservations.state} = 'reserved' or ${holds.state} = 'holding')`,
        ),
      )
      .limit(1);
    return row !== undefined;
  },
});
