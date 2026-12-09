import { ledgerAccounts, ledgerEntries, ledgerPostings } from '@engagement-exchange/db';
import type { Executor } from '@engagement-exchange/ledger';
import { and, asc, eq, inArray, ne } from 'drizzle-orm';
import type { LegacyLine } from '../../domain/wallet/wallets.ts';
import type { LegacyWalletReader } from '../../ports/wallet/legacy-wallets.ts';

const legacyKinds = ['user_wallet', 'user_pending'] as const;

export const drizzleLegacyWalletReader = (db: Executor): LegacyWalletReader => ({
  holders: async () => {
    const rows = await db
      .selectDistinct({ userId: ledgerAccounts.ownerUserId })
      .from(ledgerAccounts)
      .where(and(inArray(ledgerAccounts.kind, legacyKinds), ne(ledgerAccounts.balance, 0n)));
    return rows.flatMap((row) => (row.userId === null ? [] : [row.userId]));
  },
});

export const drizzleLegacyWallets = (tx: Executor) => ({
  lock: async (userId: string): Promise<readonly LegacyLine[]> => {
    const accounts = await tx
      .select({ id: ledgerAccounts.id, kind: ledgerAccounts.kind })
      .from(ledgerAccounts)
      .where(and(eq(ledgerAccounts.ownerUserId, userId), inArray(ledgerAccounts.kind, legacyKinds)))
      .for('update');
    if (accounts.length === 0) return [];
    const rows = await tx
      .select({
        id: ledgerPostings.id,
        accountId: ledgerPostings.accountId,
        kind: ledgerEntries.kind,
        minor: ledgerPostings.amount,
      })
      .from(ledgerPostings)
      .innerJoin(ledgerEntries, eq(ledgerEntries.id, ledgerPostings.entryId))
      .where(
        inArray(
          ledgerPostings.accountId,
          accounts.map((account) => account.id),
        ),
      )
      .orderBy(asc(ledgerPostings.id));
    const walletIds = new Set(
      accounts.filter((account) => account.kind === 'user_wallet').map((account) => account.id),
    );
    return rows.map((row) => ({
      id: row.id,
      account: walletIds.has(row.accountId) ? 'wallet' : 'pending',
      kind: row.kind,
      minor: row.minor,
    }));
  },
});
