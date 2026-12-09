import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  char,
  check,
  foreignKey,
  index,
  jsonb,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { auth_users } from './auth.ts';
import { id, oneOf, timestamptz } from './columns.ts';

export const ledgerAccountKinds = [
  'user_wallet',
  'user_pending',
  'user_campaign',
  'user_earnings',
  'user_earnings_pending',
  'campaign_escrow',
  'platform_revenue',
  'provider_clearing',
  'payout_in_flight',
  'promo_pool',
] as const;

export const ledgerCurrencies = ['EGP'] as const;

const userKinds =
  "('user_wallet', 'user_pending', 'user_campaign', 'user_earnings', 'user_earnings_pending', 'payout_in_flight')";

export const ledgerAccounts = pgTable(
  'ledger_accounts',
  {
    id: id(),
    kind: text('kind', { enum: ledgerAccountKinds }).notNull(),
    ownerUserId: uuid('owner_user_id').references(() => auth_users.id),
    campaignId: uuid('campaign_id'),
    provider: text('provider'),
    currency: char('currency', { length: 3, enum: ledgerCurrencies }).notNull(),
    tracked: boolean('tracked').notNull(),
    balance: bigint('balance', { mode: 'bigint' })
      .notNull()
      .default(sql`0`),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (table) => [
    check('ledger_accounts_kind_check', oneOf(table.kind, ledgerAccountKinds)),
    check('ledger_accounts_currency_check', oneOf(table.currency, ledgerCurrencies)),
    check(
      'ledger_accounts_balance_nonnegative',
      sql`not ${table.tracked} or ${table.balance} >= 0`,
    ),
    check(
      'ledger_accounts_owner_matches_kind',
      sql`((${table.kind} in ${sql.raw(userKinds)}) = (${table.ownerUserId} is not null))
        and ((${table.kind} = 'campaign_escrow') = (${table.campaignId} is not null))
        and ((${table.kind} = 'provider_clearing') = (${table.provider} is not null))`,
    ),
    unique('ledger_accounts_id_currency_unique').on(table.id, table.currency),
    uniqueIndex('ledger_accounts_user_kind_unique')
      .on(table.kind, table.ownerUserId)
      .where(sql`${table.ownerUserId} is not null`),
    uniqueIndex('ledger_accounts_escrow_unique')
      .on(table.kind, table.campaignId)
      .where(sql`${table.campaignId} is not null`),
    uniqueIndex('ledger_accounts_system_unique')
      .on(table.kind)
      .where(sql`${table.kind} in ('platform_revenue', 'promo_pool')`),
    uniqueIndex('ledger_accounts_provider_unique')
      .on(table.kind, table.provider)
      .where(sql`${table.provider} is not null`),
  ],
);

export const ledgerEntries = pgTable(
  'ledger_entries',
  {
    id: id(),
    idempotencyKey: text('idempotency_key').notNull(),
    kind: text('kind').notNull(),
    refType: text('ref_type').notNull(),
    refId: text('ref_id').notNull(),
    currency: char('currency', { length: 3, enum: ledgerCurrencies }).notNull(),
    actorUserId: uuid('actor_user_id').references(() => auth_users.id),
    memo: jsonb('memo').notNull().default({}),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (table) => [
    unique('ledger_entries_idempotency_key_unique').on(table.idempotencyKey),
    check('ledger_entries_currency_check', oneOf(table.currency, ledgerCurrencies)),
    index('ledger_entries_ref_idx').on(table.refType, table.refId),
  ],
);

export const ledgerPostings = pgTable(
  'ledger_postings',
  {
    id: id(),
    entryId: uuid('entry_id')
      .notNull()
      .references(() => ledgerEntries.id),
    accountId: uuid('account_id').notNull(),
    currency: char('currency', { length: 3, enum: ledgerCurrencies }).notNull(),
    amount: bigint('amount', { mode: 'bigint' }).notNull(),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (table) => [
    check('ledger_postings_amount_nonzero', sql`${table.amount} <> 0`),
    foreignKey({
      name: 'ledger_postings_account_currency_fk',
      columns: [table.accountId, table.currency],
      foreignColumns: [ledgerAccounts.id, ledgerAccounts.currency],
    }),
    index('ledger_postings_account_idx').on(table.accountId, table.id),
    index('ledger_postings_entry_idx').on(table.entryId),
  ],
);
