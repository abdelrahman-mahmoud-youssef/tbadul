import { sql } from 'drizzle-orm';
import {
  bigint,
  char,
  check,
  index,
  integer,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { auth_users } from './auth.ts';
import { id, oneOf, timestamptz } from './columns.ts';
import { ledgerCurrencies } from './ledger.ts';

export const payoutStates = ['requested', 'settled', 'failed'] as const;

export const intentStates = ['created', 'paid', 'failed', 'expired'] as const;

export const payouts = pgTable(
  'payouts',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => auth_users.id),
    amountMinor: bigint('amount_minor', { mode: 'bigint' }).notNull(),
    currency: char('currency', { length: 3, enum: ledgerCurrencies }).notNull(),
    state: text('state', { enum: payoutStates }).notNull(),
    provider: text('provider').notNull(),
    providerRef: text('provider_ref'),
    clientReference: uuid('client_reference').notNull(),
    version: integer('version').notNull().default(0),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (table) => [
    check('payouts_state_check', oneOf(table.state, payoutStates)),
    check('payouts_currency_check', oneOf(table.currency, ledgerCurrencies)),
    check('payouts_amount_positive', sql`${table.amountMinor} > 0`),
    unique('payouts_client_reference_unique').on(table.clientReference),
    index('payouts_user_idx').on(table.userId, table.createdAt),
  ],
);

export const paymentIntents = pgTable(
  'payment_intents',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => auth_users.id),
    amountMinor: bigint('amount_minor', { mode: 'bigint' }).notNull(),
    provider: text('provider').notNull(),
    specialReference: uuid('special_reference').notNull(),
    providerOrderRef: text('provider_order_ref'),
    state: text('state', { enum: intentStates }).notNull(),
    version: integer('version').notNull().default(0),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (table) => [
    check('payment_intents_state_check', oneOf(table.state, intentStates)),
    check('payment_intents_amount_positive', sql`${table.amountMinor} > 0`),
    unique('payment_intents_special_reference_unique').on(table.specialReference),
    uniqueIndex('payment_intents_provider_order_unique')
      .on(table.providerOrderRef)
      .where(sql`${table.providerOrderRef} is not null`),
  ],
);
