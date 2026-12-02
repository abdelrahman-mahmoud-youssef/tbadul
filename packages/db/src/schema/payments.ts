import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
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

export const payoutChannels = [
  'vodafone_cash',
  'etisalat_cash',
  'orange_cash',
  'bank_wallet',
  'bank_account',
] as const;

export const payoutDestinations = pgTable(
  'payout_destinations',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => auth_users.id),
    channel: text('channel', { enum: payoutChannels }).notNull(),
    destination: text('destination').notNull(),
    createdAt: timestamptz('created_at').notNull(),
  },
  (table) => [
    check('payout_destinations_channel_check', oneOf(table.channel, payoutChannels)),
    unique('payout_destinations_unique').on(table.userId, table.channel, table.destination),
  ],
);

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
    channel: text('channel', { enum: payoutChannels }).notNull(),
    destinationId: uuid('destination_id')
      .notNull()
      .references(() => payoutDestinations.id),
    firstWithdrawal: boolean('first_withdrawal').notNull(),
    failureReason: text('failure_reason'),
    decidedBy: uuid('decided_by').references(() => auth_users.id),
    decidedAt: timestamptz('decided_at'),
  },
  (table) => [
    check('payouts_state_check', oneOf(table.state, payoutStates)),
    check('payouts_currency_check', oneOf(table.currency, ledgerCurrencies)),
    check('payouts_amount_positive', sql`${table.amountMinor} > 0`),
    check('payouts_channel_check', oneOf(table.channel, payoutChannels)),
    check(
      'payouts_decision_recorded',
      sql`(${table.state} = 'requested') = (${table.decidedAt} is null)
        and (${table.state} <> 'settled' or ${table.providerRef} is not null)
        and (${table.state} <> 'failed' or ${table.failureReason} is not null)`,
    ),
    unique('payouts_client_reference_unique').on(table.clientReference),
    index('payouts_user_idx').on(table.userId, table.createdAt),
    uniqueIndex('payouts_one_open_per_user')
      .on(table.userId)
      .where(sql`${table.state} = 'requested'`),
    index('payouts_open_idx')
      .on(table.createdAt)
      .where(sql`${table.state} = 'requested'`),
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
