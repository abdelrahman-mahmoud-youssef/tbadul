import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { DatabaseError } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, type Database, type DatabaseClient } from './client.ts';
import {
  accountClaims,
  auth_users,
  campaigns,
  campaignTargets,
  holds,
  linkedAccounts,
  payoutDestinations,
  payouts,
  platformAccounts,
  reservations,
  strikes,
  taskChecks,
  taskExclusions,
  withdrawalFreezes,
} from './schema/index.ts';
import { providedDatabaseUrl } from './testing/index.ts';

const databaseUrl = providedDatabaseUrl();

const failure = async (query: PromiseLike<unknown>): Promise<DatabaseError> => {
  const error: unknown = await query.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  if (error instanceof Error && error.cause instanceof DatabaseError) return error.cause;
  if (error instanceof DatabaseError) return error;
  throw new Error('expected the database to refuse the query');
};

const single = <T>(rows: readonly T[]): T => {
  const [row] = rows;
  if (row === undefined || rows.length !== 1)
    throw new Error(`expected one row, got ${rows.length}`);
  return row;
};

describe.skipIf(databaseUrl === null)('the exchange tables', () => {
  let client: DatabaseClient;
  let db: Database;
  const now = new Date('2026-01-01T00:00:00Z');

  beforeAll(() => {
    client = createDatabase(databaseUrl ?? '');
    db = client.db;
  });

  afterAll(async () => {
    await client.close();
  });

  const user = async () =>
    single(
      await db
        .insert(auth_users)
        .values({ name: 'user', email: `${randomUUID()}@example.test`, updatedAt: now })
        .returning(),
    );

  const account = async () =>
    single(
      await db
        .insert(platformAccounts)
        .values({ platform: 'tiktok', externalId: randomUUID() })
        .returning(),
    );

  const performer = async () => {
    const owner = await user();
    const platformAccount = await account();
    const claim = single(
      await db
        .insert(accountClaims)
        .values({
          userId: owner.id,
          platform: 'tiktok',
          platformAccountId: platformAccount.id,
          handle: 'someone',
          state: 'verified',
          eligibility: { eligible: true, results: [] },
          nextVerifyAt: now,
          startedAt: now,
          expiresAt: now,
        })
        .returning(),
    );
    const link = single(
      await db
        .insert(linkedAccounts)
        .values({
          userId: owner.id,
          platform: 'tiktok',
          platformAccountId: platformAccount.id,
          claimId: claim.id,
          status: 'active',
          linkedAt: now,
        })
        .returning(),
    );
    return { user: owner, platformAccount, link };
  };

  const campaign = async (state: typeof campaigns.$inferInsert.state = 'active') =>
    single(
      await db
        .insert(campaigns)
        .values({
          advertiserUserId: (await user()).id,
          platform: 'tiktok',
          title: 'campaign',
          state,
          currency: 'EGP',
        })
        .returning(),
    );

  const target = async (
    overrides: Partial<typeof campaignTargets.$inferInsert> = {},
    state: typeof campaigns.$inferInsert.state = 'active',
  ) =>
    single(
      await db
        .insert(campaignTargets)
        .values({
          campaignId: (await campaign(state)).id,
          kind: 'follow',
          platform: 'tiktok',
          targetAccountId: (await account()).id,
          slotsTotal: 3,
          rewardMinor: 500n,
          feeMinor: 100n,
          ...overrides,
        })
        .returning(),
    );

  const reserve = async (
    targetId: string,
    who?: Awaited<ReturnType<typeof performer>>,
    state: typeof reservations.$inferInsert.state = 'reserved',
  ) => {
    const actor = who ?? (await performer());
    return single(
      await db
        .insert(reservations)
        .values({
          targetId,
          userId: actor.user.id,
          linkedAccountId: actor.link.id,
          performerPlatformAccountId: actor.platformAccount.id,
          state,
          reservedAt: now,
          expiresAt: now,
        })
        .returning(),
    );
  };

  const hold = async (reservation: typeof reservations.$inferSelect, campaignId: string) =>
    single(
      await db
        .insert(holds)
        .values({
          reservationId: reservation.id,
          userId: reservation.userId,
          campaignId,
          targetId: reservation.targetId,
          performerPlatformAccountId: reservation.performerPlatformAccountId,
          rewardMinor: 500n,
          feeMinor: 100n,
          state: 'holding',
          startsAt: now,
          endsAt: new Date(now.getTime() + 1000),
          plannedChecks: [now],
          nextCheckAt: now,
        })
        .returning(),
    );

  it('refuses a target whose taken slots exceed its total', async () => {
    const row = await target({ slotsTotal: 2 });

    const refused = await failure(
      db.update(campaignTargets).set({ slotsTaken: 3 }).where(eq(campaignTargets.id, row.id)),
    );

    expect(refused.constraint).toBe('campaign_targets_slots_bounds');
  });

  it('refuses a negative count of taken slots', async () => {
    const row = await target();

    const refused = await failure(
      db.update(campaignTargets).set({ slotsTaken: -1 }).where(eq(campaignTargets.id, row.id)),
    );

    expect(refused.constraint).toBe('campaign_targets_slots_bounds');
  });

  it('refuses a follow target without an account and a like target without a content id', async () => {
    const follow = await failure(target({ targetAccountId: null as unknown as string }));
    const like = await failure(
      target({ kind: 'like', targetAccountId: null as unknown as string, contentId: null }),
    );

    expect(follow.constraint).toBe('campaign_targets_subject');
    expect(like.constraint).toBe('campaign_targets_subject');
  });

  it('refuses a target that pays nothing and charges nothing', async () => {
    const refused = await failure(target({ rewardMinor: 0n, feeMinor: 0n }));

    expect(refused.constraint).toBe('campaign_targets_amounts');
  });

  it('refuses a second live reservation by one user for a target, but not after it expired', async () => {
    const row = await target();
    const actor = await performer();
    const first = await reserve(row.id, actor);

    const refused = await failure(reserve(row.id, actor));
    await db.update(reservations).set({ state: 'expired' }).where(eq(reservations.id, first.id));
    await reserve(row.id, actor);

    expect(refused.constraint).toBe('reservations_one_per_user_target');
  });

  it('refuses the same comment text twice on one target while the first is live', async () => {
    const row = await target({ kind: 'comment', contentId: 'c1', targetAccountId: null });
    const first = await performer();
    const second = await performer();
    await db.insert(reservations).values({
      targetId: row.id,
      userId: first.user.id,
      linkedAccountId: first.link.id,
      performerPlatformAccountId: first.platformAccount.id,
      state: 'reserved',
      reservedAt: now,
      expiresAt: now,
      textFingerprint: 'same',
    });

    const refused = await failure(
      db.insert(reservations).values({
        targetId: row.id,
        userId: second.user.id,
        linkedAccountId: second.link.id,
        performerPlatformAccountId: second.platformAccount.id,
        state: 'reserved',
        reservedAt: now,
        expiresAt: now,
        textFingerprint: 'same',
      }),
    );

    expect(refused.constraint).toBe('reservations_comment_text_unique');
  });

  it('refuses a second hold for one reservation', async () => {
    const row = await target();
    const reservation = await reserve(row.id);
    await hold(reservation, row.campaignId);

    const refused = await failure(hold(reservation, row.campaignId));

    expect(refused.constraint).toBe('holds_reservation_unique');
  });

  it('lets a hold go from holding to released and never back', async () => {
    const row = await target();
    const held = await hold(await reserve(row.id), row.campaignId);
    await db.update(holds).set({ state: 'released' }).where(eq(holds.id, held.id));

    const back = await failure(
      db.update(holds).set({ state: 'holding' }).where(eq(holds.id, held.id)),
    );
    const across = await failure(
      db.update(holds).set({ state: 'reversed' }).where(eq(holds.id, held.id)),
    );

    expect(back.message).toContain('cannot change state from released to holding');
    expect(across.message).toContain('cannot change state from released to reversed');
  });

  it('refuses a reservation moving from released to held', async () => {
    const row = await target();
    const reservation = await reserve(row.id, undefined, 'released');

    const refused = await failure(
      db.update(reservations).set({ state: 'held' }).where(eq(reservations.id, reservation.id)),
    );

    expect(refused.message).toContain('cannot change state from released to held');
  });

  it('follows the campaign transition table', async () => {
    const draft = await campaign('draft');
    const cancelled = await campaign('cancelled');

    const skipped = await failure(
      db.update(campaigns).set({ state: 'completed' }).where(eq(campaigns.id, draft.id)),
    );
    const revived = await failure(
      db.update(campaigns).set({ state: 'active' }).where(eq(campaigns.id, cancelled.id)),
    );
    await db.update(campaigns).set({ state: 'active' }).where(eq(campaigns.id, draft.id));
    await db.update(campaigns).set({ title: 'renamed' }).where(eq(campaigns.id, draft.id));

    expect(skipped.message).toContain('cannot change state from draft to completed');
    expect(revived.message).toContain('cannot change state from cancelled to active');
  });

  const payoutOf = async (state: 'requested' | 'settled', userId?: string) => {
    const ownerId = userId ?? (await user()).id;
    const destination = single(
      await db
        .insert(payoutDestinations)
        .values({
          userId: ownerId,
          channel: 'vodafone_cash',
          destination: randomUUID(),
          createdAt: new Date(),
        })
        .returning(),
    );
    return db
      .insert(payouts)
      .values({
        userId: ownerId,
        amountMinor: 100n,
        currency: 'EGP',
        state,
        provider: 'manual',
        clientReference: randomUUID(),
        channel: 'vodafone_cash',
        destinationId: destination.id,
        firstWithdrawal: true,
        ...(state === 'settled' && { decidedAt: new Date(), providerRef: 'ref' }),
      })
      .returning();
  };

  it('refuses a payout leaving a settled state', async () => {
    const row = single(await payoutOf('settled'));

    const refused = await failure(
      db
        .update(payouts)
        .set({ state: 'failed', failureReason: 'late' })
        .where(eq(payouts.id, row.id)),
    );

    expect(refused.message).toContain('cannot change state from settled to failed');
  });

  it('keeps one open payout per user and records every decision', async () => {
    const owner = await user();
    const open = single(await payoutOf('requested', owner.id));

    const second = await failure(payoutOf('requested', owner.id));
    const unrecorded = await failure(
      db.update(payouts).set({ state: 'settled' }).where(eq(payouts.id, open.id)),
    );

    expect(second.message).toContain('payouts_one_open_per_user');
    expect(unrecorded.message).toContain('payouts_decision_recorded');
  });

  it('refuses a second active withdrawal freeze but allows one after a lift', async () => {
    const owner = await user();
    const admin = await user();
    const first = single(
      await db
        .insert(withdrawalFreezes)
        .values({ userId: owner.id, reason: 'strikes' })
        .returning(),
    );

    const refused = await failure(
      db.insert(withdrawalFreezes).values({ userId: owner.id, reason: 'strikes' }),
    );
    await db
      .update(withdrawalFreezes)
      .set({ liftedAt: now, liftedBy: admin.id })
      .where(eq(withdrawalFreezes.id, first.id));
    await db.insert(withdrawalFreezes).values({ userId: owner.id, reason: 'strikes' });

    expect(refused.constraint).toBe('withdrawal_freezes_one_active');
  });

  it('refuses a second strike for one violation', async () => {
    const row = await target();
    const reservation = await reserve(row.id);
    const values = {
      userId: reservation.userId,
      reservationId: reservation.id,
      reason: 'unfollowed_after_hold',
    } as const;
    await db.insert(strikes).values(values);

    const refused = await failure(db.insert(strikes).values(values));

    expect(refused.constraint).toBe('strikes_reservation_reason_unique');
  });

  it('refuses a second exclusion for one account and target', async () => {
    const row = await target();
    const excluded = await account();
    const values = {
      targetId: row.id,
      platformAccountId: excluded.id,
      reason: 'already_following',
      at: now,
    } as const;
    await db.insert(taskExclusions).values(values);

    const refused = await failure(db.insert(taskExclusions).values(values));

    expect(refused.constraint).toBe('task_exclusions_target_account_unique');
  });

  it.each(['task_checks', 'strikes'])('keeps %s append-only', async (table) => {
    const row = await target();
    const reservation = await reserve(row.id);
    await db.insert(taskChecks).values({
      reservationId: reservation.id,
      purpose: 'submit',
      kind: 'follows',
      outcome: 'verified',
      checkedAt: now,
    });
    await db.insert(strikes).values({
      userId: reservation.userId,
      reservationId: reservation.id,
      reason: 'admin',
    });

    const updated = await failure(db.execute(sql`update ${sql.identifier(table)} set id = id`));
    const deleted = await failure(db.execute(sql`delete from ${sql.identifier(table)}`));

    expect(updated.message).toContain('append-only');
    expect(deleted.message).toContain('append-only');
  });
});
