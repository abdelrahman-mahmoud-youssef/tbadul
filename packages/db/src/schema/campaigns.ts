import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  bigint,
  char,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  uuid,
} from 'drizzle-orm/pg-core';
import { auth_users } from './auth.ts';
import { id, oneOf, timestamptz } from './columns.ts';
import { ledgerCurrencies } from './ledger.ts';
import { platformAccounts } from './platform-accounts.ts';
import { platforms } from './platform.ts';

export const campaignStates = [
  'draft',
  'active',
  'paused',
  'cancelling',
  'cancelled',
  'completed',
  'suspended',
] as const;

export const targetKinds = ['follow', 'like', 'comment'] as const;

export const campaigns = pgTable(
  'campaigns',
  {
    id: id(),
    advertiserUserId: uuid('advertiser_user_id')
      .notNull()
      .references(() => auth_users.id),
    platform: text('platform', { enum: platforms }).notNull(),
    title: text('title').notNull(),
    state: text('state', { enum: campaignStates }).notNull(),
    currency: char('currency', { length: 3, enum: ledgerCurrencies }).notNull(),
    budgetMinor: bigint('budget_minor', { mode: 'bigint' }),
    fundedAt: timestamptz('funded_at'),
    endsAt: timestamptz('ends_at'),
    cancelledAt: timestamptz('cancelled_at'),
    suspendedReason: text('suspended_reason'),
    version: integer('version').notNull().default(0),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    updatedAt: timestamptz('updated_at').notNull().defaultNow(),
  },
  (table) => [
    check('campaigns_platform_check', oneOf(table.platform, platforms)),
    check('campaigns_state_check', oneOf(table.state, campaignStates)),
    check('campaigns_currency_check', oneOf(table.currency, ledgerCurrencies)),
    check(
      'campaigns_budget_positive',
      sql`${table.budgetMinor} is null or ${table.budgetMinor} > 0`,
    ),
    index('campaigns_advertiser_idx').on(table.advertiserUserId, table.createdAt.desc()),
    index('campaigns_active_idx')
      .on(table.id)
      .where(sql`${table.state} = 'active'`),
  ],
);

export const campaignTargets = pgTable(
  'campaign_targets',
  {
    id: id(),
    campaignId: uuid('campaign_id')
      .notNull()
      .references(() => campaigns.id),
    kind: text('kind', { enum: targetKinds }).notNull(),
    platform: text('platform', { enum: platforms }).notNull(),
    targetAccountId: uuid('target_account_id').references(() => platformAccounts.id),
    contentId: text('content_id'),
    contentUrl: text('content_url'),
    companionOfTargetId: uuid('companion_of_target_id').references(
      (): AnyPgColumn => campaignTargets.id,
    ),
    slotsTotal: integer('slots_total').notNull(),
    slotsTaken: integer('slots_taken').notNull().default(0),
    rewardMinor: bigint('reward_minor', { mode: 'bigint' }).notNull(),
    feeMinor: bigint('fee_minor', { mode: 'bigint' }).notNull(),
    commentRules: jsonb('comment_rules'),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (table) => [
    check('campaign_targets_kind_check', oneOf(table.kind, targetKinds)),
    check('campaign_targets_platform_check', oneOf(table.platform, platforms)),
    check(
      'campaign_targets_slots_bounds',
      sql`${table.slotsTotal} >= 0 and ${table.slotsTaken} >= 0 and ${table.slotsTaken} <= ${table.slotsTotal}`,
    ),
    check(
      'campaign_targets_amounts',
      sql`${table.rewardMinor} >= 0 and ${table.feeMinor} >= 0 and ${table.rewardMinor} + ${table.feeMinor} > 0`,
    ),
    check(
      'campaign_targets_subject',
      sql`(${table.kind} = 'follow' and ${table.targetAccountId} is not null and ${table.contentId} is null)
        or (${table.kind} <> 'follow' and ${table.contentId} is not null)`,
    ),
    index('campaign_targets_campaign_idx').on(table.campaignId),
    index('campaign_targets_feed_idx')
      .on(table.kind, table.createdAt)
      .where(sql`${table.slotsTaken} < ${table.slotsTotal}`),
  ],
);
