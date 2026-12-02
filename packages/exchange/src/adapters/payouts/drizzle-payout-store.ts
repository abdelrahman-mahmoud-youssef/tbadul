import { payoutDestinations, payouts } from '@engagement-exchange/db';
import type { Executor } from '@engagement-exchange/ledger';
import { and, desc, eq, lt, sql, type SQL } from 'drizzle-orm';
import type { Payout, PayoutStore } from '../../ports/payouts/payout-store.ts';

const columns = {
  id: payouts.id,
  userId: payouts.userId,
  amountMinor: payouts.amountMinor,
  state: payouts.state,
  channel: payouts.channel,
  destination: payoutDestinations.destination,
  firstWithdrawal: payouts.firstWithdrawal,
  createdAt: payouts.createdAt,
  decidedAt: payouts.decidedAt,
  reference: payouts.providerRef,
  failureReason: payouts.failureReason,
  version: payouts.version,
};

const toPayout = (row: {
  readonly [Key in keyof typeof columns]: (typeof columns)[Key]['_']['data'] | null;
}): Payout => ({
  id: row.id ?? '',
  userId: row.userId ?? '',
  amountMinor: row.amountMinor ?? 0n,
  state: row.state ?? 'requested',
  channel: row.channel ?? 'vodafone_cash',
  destination: row.destination ?? '',
  firstWithdrawal: row.firstWithdrawal ?? false,
  createdAt: row.createdAt?.getTime() ?? 0,
  decidedAt: row.decidedAt?.getTime() ?? null,
  reference: row.reference,
  failureReason: row.failureReason,
  version: row.version ?? 0,
});

export const drizzlePayoutStore = (db: Executor): PayoutStore => {
  const select = () =>
    db
      .select(columns)
      .from(payouts)
      .innerJoin(payoutDestinations, eq(payoutDestinations.id, payouts.destinationId));

  const one = async (where: SQL | undefined, locking = false): Promise<Payout | undefined> => {
    const query = select().where(where);
    const [row] = await (locking ? query.for('update', { of: payouts }) : query);
    return row === undefined ? undefined : toPayout(row);
  };

  const require = async (id: string): Promise<Payout> => {
    const payout = await one(eq(payouts.id, id));
    if (payout === undefined) throw new Error(`payout ${id} vanished inside its transaction`);
    return payout;
  };

  return {
    newId: async () => {
      const { rows } = await db.execute<{ id: string }>(sql`select uuidv7() as id`);
      const id = rows[0]?.id;
      if (id === undefined) throw new Error('the database returned no id');
      return id;
    },

    destination: async (userId, channel, value, at) => {
      await db
        .insert(payoutDestinations)
        .values({
          userId,
          channel,
          destination: value,
          createdAt: new Date(at),
        })
        .onConflictDoNothing();
      const [row] = await db
        .select({
          id: payoutDestinations.id,
          createdAt: payoutDestinations.createdAt,
        })
        .from(payoutDestinations)
        .where(
          and(
            eq(payoutDestinations.userId, userId),
            eq(payoutDestinations.channel, channel),
            eq(payoutDestinations.destination, value),
          ),
        );
      if (row === undefined) throw new Error('a payout destination was not stored');
      return { id: row.id, createdAt: row.createdAt.getTime() };
    },

    open: (userId) => one(and(eq(payouts.userId, userId), eq(payouts.state, 'requested'))),

    hasAny: async (userId) =>
      (await db.select({ id: payouts.id }).from(payouts).where(eq(payouts.userId, userId)).limit(1))
        .length > 0,

    insert: async (payout) => {
      await db.insert(payouts).values({
        id: payout.id,
        userId: payout.userId,
        amountMinor: payout.amountMinor,
        currency: 'EGP',
        state: 'requested',
        provider: 'manual',
        clientReference: payout.id,
        channel: payout.channel,
        destinationId: payout.destinationId,
        firstWithdrawal: payout.firstWithdrawal,
        createdAt: new Date(payout.at),
      });
      return require(payout.id);
    },

    lock: (id) => one(eq(payouts.id, id), true),

    decide: async (payout, decision, actorUserId, at) => {
      const changed = await db
        .update(payouts)
        .set({
          state: decision.state,
          version: payout.version + 1,
          decidedBy: actorUserId,
          decidedAt: new Date(at),
          ...(decision.state === 'settled'
            ? { providerRef: decision.reference }
            : { failureReason: decision.reason }),
        })
        .where(and(eq(payouts.id, payout.id), eq(payouts.version, payout.version)))
        .returning({ id: payouts.id });
      if (changed.length === 0) throw new Error(`payout ${payout.id} changed under its lock`);
      return require(payout.id);
    },

    list: async ({ userId, state, limit, before }) => {
      const rows = await select()
        .where(
          and(
            userId === undefined ? undefined : eq(payouts.userId, userId),
            state === undefined ? undefined : eq(payouts.state, state),
            before === undefined ? undefined : lt(payouts.id, before),
          ),
        )
        .orderBy(desc(payouts.id))
        .limit(limit);
      return rows.map(toPayout);
    },

    find: (id) => one(eq(payouts.id, id)),
  };
};
