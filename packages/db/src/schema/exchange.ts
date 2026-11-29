import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { auth_users } from './auth.ts';
import { campaigns, campaignTargets } from './campaigns.ts';
import { id, oneOf, timestamptz } from './columns.ts';
import { linkedAccounts } from './linked-accounts.ts';
import { platformAccounts } from './platform-accounts.ts';

export const reservationStates = [
  'reserved',
  'held',
  'released',
  'reversed',
  'expired',
  'cancelled',
] as const;

export const holdStates = ['holding', 'released', 'reversed'] as const;

export const reversalReasons = [
  'unfollowed',
  'unliked',
  'comment_removed',
  'account_gone',
  'advertiser_rejected',
  'unverifiable',
  'admin',
] as const;

export const resolutionReasons = ['verified', 'unverified_cap', ...reversalReasons] as const;

export const checkPurposes = ['submit', 'recheck', 'gate', 'spot'] as const;

export const taskCheckKinds = ['follows', 'liked'] as const;

export const taskCheckOutcomes = [
  'verified',
  'not_following',
  'private',
  'not_found',
  'inconclusive',
] as const;

export const exclusionReasons = ['already_following', 'already_liked'] as const;

const liveStates = sql.raw("('reserved', 'held', 'released')");

export const reservations = pgTable(
  'reservations',
  {
    id: id(),
    targetId: uuid('target_id')
      .notNull()
      .references(() => campaignTargets.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => auth_users.id),
    linkedAccountId: uuid('linked_account_id')
      .notNull()
      .references(() => linkedAccounts.id),
    performerPlatformAccountId: uuid('performer_platform_account_id')
      .notNull()
      .references(() => platformAccounts.id),
    state: text('state', { enum: reservationStates }).notNull(),
    reservedAt: timestamptz('reserved_at').notNull(),
    expiresAt: timestamptz('expires_at').notNull(),
    submittedText: text('submitted_text'),
    textFingerprint: text('text_fingerprint'),
    nextSubmitAt: timestamptz('next_submit_at'),
    reversalReason: text('reversal_reason', { enum: reversalReasons }),
    ipHash: text('ip_hash'),
    uaHash: text('ua_hash'),
    version: integer('version').notNull().default(0),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (table) => [
    check('reservations_state_check', oneOf(table.state, reservationStates)),
    check('reservations_reversal_reason_check', oneOf(table.reversalReason, reversalReasons)),
    uniqueIndex('reservations_one_per_user_target')
      .on(table.targetId, table.userId)
      .where(sql`${table.state} in ${liveStates}`),
    uniqueIndex('reservations_comment_text_unique')
      .on(table.targetId, table.textFingerprint)
      .where(sql`${table.textFingerprint} is not null and ${table.state} in ${liveStates}`),
    index('reservations_user_state_idx').on(table.userId, table.state),
    index('reservations_expiry_idx')
      .on(table.expiresAt)
      .where(sql`${table.state} = 'reserved'`),
    index('reservations_performer_idx').on(table.performerPlatformAccountId),
  ],
);

export const holds = pgTable(
  'holds',
  {
    id: id(),
    reservationId: uuid('reservation_id')
      .notNull()
      .references(() => reservations.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => auth_users.id),
    campaignId: uuid('campaign_id')
      .notNull()
      .references(() => campaigns.id),
    targetId: uuid('target_id')
      .notNull()
      .references(() => campaignTargets.id),
    performerPlatformAccountId: uuid('performer_platform_account_id')
      .notNull()
      .references(() => platformAccounts.id),
    rewardMinor: bigint('reward_minor', { mode: 'bigint' }).notNull(),
    feeMinor: bigint('fee_minor', { mode: 'bigint' }).notNull(),
    state: text('state', { enum: holdStates }).notNull(),
    startsAt: timestamptz('starts_at').notNull(),
    endsAt: timestamptz('ends_at').notNull(),
    plannedChecks: timestamptz('planned_checks').array().notNull(),
    nextCheckAt: timestamptz('next_check_at').notNull(),
    checksDone: integer('checks_done').notNull().default(0),
    blockedReason: text('blocked_reason'),
    extendedUntil: timestamptz('extended_until'),
    resolvedAt: timestamptz('resolved_at'),
    resolutionReason: text('resolution_reason', { enum: resolutionReasons }),
    version: integer('version').notNull().default(0),
    spotCheckAt: timestamptz('spot_check_at'),
  },
  (table) => [
    unique('holds_reservation_unique').on(table.reservationId),
    check('holds_state_check', oneOf(table.state, holdStates)),
    check('holds_resolution_reason_check', oneOf(table.resolutionReason, resolutionReasons)),
    check('holds_amounts', sql`${table.rewardMinor} >= 0 and ${table.feeMinor} >= 0`),
    check('holds_period', sql`${table.endsAt} > ${table.startsAt}`),
    index('holds_due_idx')
      .on(table.nextCheckAt)
      .where(sql`${table.state} = 'holding'`),
    index('holds_performer_state_idx').on(table.performerPlatformAccountId, table.state),
    index('holds_spot_due_idx')
      .on(table.spotCheckAt)
      .where(sql`${table.spotCheckAt} is not null`),
  ],
);

export const taskChecks = pgTable(
  'task_checks',
  {
    id: id(),
    reservationId: uuid('reservation_id')
      .notNull()
      .references(() => reservations.id),
    purpose: text('purpose', { enum: checkPurposes }).notNull(),
    kind: text('kind', { enum: taskCheckKinds }).notNull(),
    outcome: text('outcome', { enum: taskCheckOutcomes }).notNull(),
    source: text('source'),
    listExhausted: boolean('list_exhausted'),
    pagesRead: integer('pages_read'),
    checkedAt: timestamptz('checked_at').notNull(),
    verificationCheckId: uuid('verification_check_id'),
  },
  (table) => [
    check('task_checks_purpose_check', oneOf(table.purpose, checkPurposes)),
    check('task_checks_kind_check', oneOf(table.kind, taskCheckKinds)),
    check('task_checks_outcome_check', oneOf(table.outcome, taskCheckOutcomes)),
    index('task_checks_reservation_idx').on(table.reservationId, table.checkedAt),
  ],
);

export const taskExclusions = pgTable(
  'task_exclusions',
  {
    id: id(),
    targetId: uuid('target_id')
      .notNull()
      .references(() => campaignTargets.id),
    platformAccountId: uuid('platform_account_id')
      .notNull()
      .references(() => platformAccounts.id),
    reason: text('reason', { enum: exclusionReasons }).notNull(),
    at: timestamptz('at').notNull(),
  },
  (table) => [
    check('task_exclusions_reason_check', oneOf(table.reason, exclusionReasons)),
    unique('task_exclusions_target_account_unique').on(table.targetId, table.platformAccountId),
  ],
);

export const invariantRuns = pgTable('invariant_runs', {
  id: id(),
  at: timestamptz('at').notNull(),
  results: jsonb('results').notNull(),
});
