import {
  campaigns,
  ledgerAccounts,
  ledgerEntries,
  ledgerPostings,
  withdrawalFreezes,
} from '@engagement-exchange/db';
import type { Executor } from '@engagement-exchange/ledger';
import { and, desc, eq, inArray, isNull, lt, sql } from 'drizzle-orm';

export interface WalletSummary {
  readonly availableMinor: bigint;
  readonly pendingMinor: bigint;
  readonly committedMinor: bigint;
  readonly frozen: boolean;
}

export interface StatementLine {
  readonly id: string;
  readonly kind: string;
  readonly minor: bigint;
  readonly postedAt: number;
}

export const drizzleWalletReader = (db: Executor) => ({
  summary: async (userId: string): Promise<WalletSummary> => {
    const own = await db
      .select({ kind: ledgerAccounts.kind, balance: ledgerAccounts.balance })
      .from(ledgerAccounts)
      .where(
        and(
          eq(ledgerAccounts.ownerUserId, userId),
          inArray(ledgerAccounts.kind, ['user_wallet', 'user_pending']),
        ),
      );
    const [committed] = await db
      .select({ total: sql<string>`coalesce(sum(${ledgerAccounts.balance}), 0)` })
      .from(ledgerAccounts)
      .innerJoin(campaigns, eq(campaigns.id, ledgerAccounts.campaignId))
      .where(
        and(eq(ledgerAccounts.kind, 'campaign_escrow'), eq(campaigns.advertiserUserId, userId)),
      );
    const [freeze] = await db
      .select({ id: withdrawalFreezes.id })
      .from(withdrawalFreezes)
      .where(and(eq(withdrawalFreezes.userId, userId), isNull(withdrawalFreezes.liftedAt)));
    const balanceOf = (kind: string) => own.find((row) => row.kind === kind)?.balance ?? 0n;
    return {
      availableMinor: balanceOf('user_wallet'),
      pendingMinor: balanceOf('user_pending'),
      committedMinor: BigInt(committed?.total ?? '0'),
      frozen: freeze !== undefined,
    };
  },

  statement: async (
    userId: string,
    limit: number,
    before?: string,
  ): Promise<readonly StatementLine[]> => {
    const rows = await db
      .select({
        id: ledgerPostings.id,
        kind: ledgerEntries.kind,
        minor: ledgerPostings.amount,
        postedAt: ledgerEntries.createdAt,
      })
      .from(ledgerPostings)
      .innerJoin(ledgerEntries, eq(ledgerEntries.id, ledgerPostings.entryId))
      .innerJoin(ledgerAccounts, eq(ledgerAccounts.id, ledgerPostings.accountId))
      .where(
        and(
          eq(ledgerAccounts.ownerUserId, userId),
          eq(ledgerAccounts.kind, 'user_wallet'),
          before === undefined ? undefined : lt(ledgerPostings.id, before),
        ),
      )
      .orderBy(desc(ledgerPostings.id))
      .limit(limit);
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      minor: row.minor,
      postedAt: row.postedAt.getTime(),
    }));
  },
});
