import {
  accountClaims,
  activeLinkIndex,
  linkedAccounts,
  telegramLinkCodes,
  telegramPollOffsets,
  type Database,
} from '@engagement-exchange/db';
import { err, ok, type Result } from '@engagement-exchange/verification';
import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { verifiedByBot, type AccountClaim } from '../../domain/claim.ts';
import { userId } from '../../domain/ids.ts';
import type { LinkRefusal } from '../../domain/telegram-link.ts';
import type { TelegramLinks } from '../../ports/telegram-links.ts';
import { countHeld, lockHeld } from './drizzle-claim-repository.ts';
import { accountWithHandle, violates, type Executor } from './rows.ts';

const advance = async (db: Executor, updateId: number) => {
  await db
    .insert(telegramPollOffsets)
    .values({ id: 1, nextOffset: updateId + 1 })
    .onConflictDoUpdate({
      target: telegramPollOffsets.id,
      set: {
        nextOffset: sql`greatest(${telegramPollOffsets.nextOffset}, excluded.next_offset)`,
        updatedAt: sql`now()`,
      },
    });
};

const markUsed = async (db: Executor, id: string, telegramUserId: string, now: number) => {
  await db
    .update(telegramLinkCodes)
    .set({ usedAt: new Date(now), telegramUserId })
    .where(eq(telegramLinkCodes.id, id));
};

export const drizzleTelegramLinks = (db: Database): TelegramLinks => ({
  openCode: async (user, now) => {
    const [row] = await db
      .select()
      .from(telegramLinkCodes)
      .where(
        and(
          eq(telegramLinkCodes.userId, user),
          isNull(telegramLinkCodes.usedAt),
          gt(telegramLinkCodes.expiresAt, new Date(now)),
        ),
      )
      .orderBy(desc(telegramLinkCodes.createdAt))
      .limit(1);
    return row === undefined
      ? undefined
      : {
          code: row.code,
          userId: userId(row.userId),
          createdAt: row.createdAt.getTime(),
          expiresAt: row.expiresAt.getTime(),
        };
  },
  issue: async (code) => {
    await db.insert(telegramLinkCodes).values({
      code: code.code,
      userId: code.userId,
      createdAt: new Date(code.createdAt),
      expiresAt: new Date(code.expiresAt),
    });
  },
  nextOffset: async () => {
    const [row] = await db.select().from(telegramPollOffsets).where(eq(telegramPollOffsets.id, 1));
    return row?.nextOffset ?? 0;
  },
  skip: (updateId) => advance(db, updateId),
  redeem: async ({ start, draft, now, maxHeld }) => {
    try {
      return await db.transaction(async (tx): Promise<Result<AccountClaim, LinkRefusal>> => {
        await advance(tx, start.updateId);
        const [code] = await tx
          .select()
          .from(telegramLinkCodes)
          .where(eq(telegramLinkCodes.code, start.code))
          .for('update');
        if (code === undefined) return err('code_unknown');
        if (code.telegramUserId !== null) {
          return err(
            code.telegramUserId === start.telegramUserId ? 'account_already_linked' : 'code_used',
          );
        }
        if (code.expiresAt.getTime() <= now) return err('code_expired');
        const claim = verifiedByBot(draft(userId(code.userId)));
        await lockHeld(tx, claim.userId, 'telegram');
        const platformAccountId = await accountWithHandle(tx, claim.accountId, claim.handle, now);
        const [owner] = await tx
          .select({ userId: linkedAccounts.userId })
          .from(linkedAccounts)
          .where(
            and(
              eq(linkedAccounts.platformAccountId, platformAccountId),
              eq(linkedAccounts.status, 'active'),
            ),
          );
        if (owner?.userId === claim.userId) {
          await markUsed(tx, code.id, start.telegramUserId, now);
          return err('account_already_linked');
        }
        if (owner !== undefined) return err('account_owned_elsewhere');
        if ((await countHeld(tx, claim.userId, 'telegram', now)) >= maxHeld) {
          return err('limit_reached');
        }
        await tx.insert(accountClaims).values({
          id: claim.id,
          userId: claim.userId,
          platform: claim.platform,
          platformAccountId,
          handle: claim.handle.value,
          state: claim.state,
          eligibility: claim.eligibility,
          nextVerifyAt: new Date(claim.nextVerifyAt),
          startedAt: new Date(claim.startedAt),
          expiresAt: new Date(claim.expiresAt),
          version: claim.version,
        });
        await tx.insert(linkedAccounts).values({
          userId: claim.userId,
          platform: claim.platform,
          platformAccountId,
          status: 'active',
          linkedAt: new Date(now),
          claimId: claim.id,
        });
        await markUsed(tx, code.id, start.telegramUserId, now);
        return ok(claim);
      });
    } catch (error) {
      if (!violates(error, activeLinkIndex)) throw error;
      await advance(db, start.updateId);
      return err('account_owned_elsewhere');
    }
  },
});
