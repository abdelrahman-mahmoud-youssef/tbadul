import {
  ledgerAccounts,
  ledgerEntries,
  ledgerPostings,
  type Database,
} from '@engagement-exchange/db';
import { and, desc, eq, lt, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { isTracked, type AccountRef } from '../../domain/account.ts';
import { isBalanced } from '../../domain/entry.ts';
import { money, type Currency } from '../../domain/money.ts';
import type { Ledger } from '../../ports/ledger.ts';

export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

export type Executor = Database | Transaction;

const owner = (ref: AccountRef) => {
  switch (ref.kind) {
    case 'user_wallet':
    case 'user_pending':
    case 'user_campaign':
    case 'user_earnings':
    case 'user_earnings_pending':
    case 'payout_in_flight':
      return { ownerUserId: ref.userId };
    case 'campaign_escrow':
      return { campaignId: ref.campaignId };
    case 'provider_clearing':
      return { provider: ref.provider };
    case 'platform_revenue':
    case 'promo_pool':
      return {};
  }
};

const locate = (ref: AccountRef): SQL | undefined => {
  const kind = eq(ledgerAccounts.kind, ref.kind);
  switch (ref.kind) {
    case 'user_wallet':
    case 'user_pending':
    case 'user_campaign':
    case 'user_earnings':
    case 'user_earnings_pending':
    case 'payout_in_flight':
      return and(kind, eq(ledgerAccounts.ownerUserId, ref.userId));
    case 'campaign_escrow':
      return and(kind, eq(ledgerAccounts.campaignId, ref.campaignId));
    case 'provider_clearing':
      return and(kind, eq(ledgerAccounts.provider, ref.provider));
    case 'platform_revenue':
    case 'promo_pool':
      return kind;
  }
};

const overdraft = z.object({
  cause: z.object({
    code: z.literal('23514'),
    constraint: z.literal('ledger_accounts_balance_nonnegative'),
  }),
});

const accountOf = async (db: Executor, ref: AccountRef) => {
  const [row] = await db.select().from(ledgerAccounts).where(locate(ref));
  return row;
};

const resolve = async (db: Executor, ref: AccountRef, currency: Currency): Promise<string> => {
  await db
    .insert(ledgerAccounts)
    .values({ kind: ref.kind, currency, tracked: isTracked(ref), ...owner(ref) })
    .onConflictDoNothing();
  const row = await accountOf(db, ref);
  if (row === undefined) throw new Error(`ledger account ${ref.kind} was not stored`);
  return row.id;
};

export const drizzleLedger = (executor: Executor): Ledger => ({
  ensureAccount: async (account, currency) => {
    await resolve(executor, account, currency);
  },

  postEntry: async (request) => {
    if (!isBalanced(request.postings)) return { ok: false, error: { kind: 'unbalanced' } };
    try {
      return await executor.transaction(async (tx) => {
        const [stored] = await tx
          .insert(ledgerEntries)
          .values({
            idempotencyKey: request.idempotencyKey,
            kind: request.kind,
            refType: request.ref.type,
            refId: request.ref.id,
            currency: request.currency,
            ...(request.actorUserId !== undefined && { actorUserId: request.actorUserId }),
            ...(request.memo !== undefined && { memo: request.memo }),
          })
          .onConflictDoNothing({ target: ledgerEntries.idempotencyKey })
          .returning({ id: ledgerEntries.id });
        if (stored === undefined) {
          const [existing] = await tx
            .select({ id: ledgerEntries.id })
            .from(ledgerEntries)
            .where(eq(ledgerEntries.idempotencyKey, request.idempotencyKey));
          if (existing === undefined) throw new Error('ledger entry vanished');
          return { ok: true as const, value: { id: existing.id, replayed: true } };
        }
        const legs: { accountId: string; amount: bigint }[] = [];
        for (const posting of request.postings) {
          legs.push({
            accountId: await resolve(tx, posting.account, request.currency),
            amount: posting.minor,
          });
        }
        await tx
          .insert(ledgerPostings)
          .values(
            legs
              .sort((a, b) => a.accountId.localeCompare(b.accountId))
              .map((leg) => ({ entryId: stored.id, currency: request.currency, ...leg })),
          );
        return { ok: true as const, value: { id: stored.id, replayed: false } };
      });
    } catch (error) {
      if (overdraft.safeParse(error).success) {
        return { ok: false, error: { kind: 'insufficient_funds' } };
      }
      throw error;
    }
  },

  balanceOf: async (account, currency) => {
    const row = await accountOf(executor, account);
    if (row === undefined) return money(0n, currency);
    if (row.tracked) return money(row.balance, row.currency);
    const [total] = await executor
      .select({ total: sql<string>`coalesce(sum(${ledgerPostings.amount}), 0)` })
      .from(ledgerPostings)
      .where(eq(ledgerPostings.accountId, row.id));
    return money(BigInt(total?.total ?? '0'), row.currency);
  },

  statementOf: async (account, limit, before) => {
    const row = await accountOf(executor, account);
    if (row === undefined) return [];
    const rows = await executor
      .select({
        id: ledgerPostings.id,
        entryId: ledgerPostings.entryId,
        kind: ledgerEntries.kind,
        minor: ledgerPostings.amount,
        postedAt: ledgerEntries.createdAt,
      })
      .from(ledgerPostings)
      .innerJoin(ledgerEntries, eq(ledgerEntries.id, ledgerPostings.entryId))
      .where(
        and(
          eq(ledgerPostings.accountId, row.id),
          before === undefined ? undefined : lt(ledgerPostings.id, before),
        ),
      )
      .orderBy(desc(ledgerPostings.id))
      .limit(limit);
    return rows.map((line) => ({ ...line, postedAt: line.postedAt.getTime() }));
  },
});
