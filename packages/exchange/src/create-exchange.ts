import type { Database } from '@engagement-exchange/db';
import type { Transaction } from '@engagement-exchange/ledger';
import type { Clock, Platform } from '@engagement-exchange/verification';
import {
  drizzleCampaignActivity,
  drizzleCampaignRepository,
} from './adapters/campaigns/drizzle-campaign-repository.ts';
import {
  drizzleCampaignInsights,
  drizzlePlatformAccountIds,
} from './adapters/campaigns/drizzle-campaign-insights.ts';
import { drizzleAnnouncements } from './adapters/announcements/drizzle-announcements.ts';
import { drizzleUnitOfWork } from './adapters/drizzle-unit-of-work.ts';
import {
  drizzleInbox,
  drizzleNotifier,
  silentNotifier,
} from './adapters/notifications/drizzle-notifications.ts';
import { drizzleOpsReader } from './adapters/ops/drizzle-ops-reader.ts';
import { drizzlePayoutStore } from './adapters/payouts/drizzle-payout-store.ts';
import { drizzleInvariants } from './adapters/reconciliation/drizzle-invariants.ts';
import {
  drizzleHoldReader,
  drizzleHoldRepository,
} from './adapters/holds/drizzle-hold-repository.ts';
import {
  drizzleOpenTaskWork,
  drizzleTaskReader,
  drizzleTaskStore,
} from './adapters/tasks/drizzle-task-repository.ts';
import { drizzleTrustStore } from './adapters/trust/drizzle-trust-store.ts';
import { drizzleUserDirectory } from './adapters/trust/drizzle-user-directory.ts';
import {
  drizzleLegacyWalletReader,
  drizzleLegacyWallets,
} from './adapters/wallet/drizzle-legacy-wallets.ts';
import { drizzleWalletReader } from './adapters/wallet/drizzle-wallet-reader.ts';
import { createCampaignWith, editCampaignWith } from './application/campaigns/create-campaign.ts';
import type { CampaignDeps } from './application/campaigns/deps.ts';
import { fundCampaignWith } from './application/campaigns/fund-campaign.ts';
import { lifecycleWith } from './application/campaigns/lifecycle.ts';
import { readCampaignsWith } from './application/campaigns/read-campaigns.ts';
import { resolveTargetsWith, type TargetRequest } from './application/campaigns/resolve-targets.ts';
import { recheckWith, type RecheckPolicy } from './application/holds/recheck.ts';
import { tickWith } from './application/holds/tick.ts';
import { payoutsWith, type PayoutPolicy } from './application/payouts/payouts.ts';
import { reconcileWith } from './application/reconciliation/reconcile.ts';
import type { TaskDeps, TaskPolicy } from './application/tasks/deps.ts';
import {
  cancelReservationWith,
  readTasksWith,
  sweepReservationsWith,
} from './application/tasks/manage-reservations.ts';
import { reserveTaskWith } from './application/tasks/reserve-task.ts';
import { submitTaskWith } from './application/tasks/submit-task.ts';
import { trustWith, type TrustPolicy } from './application/trust/trust.ts';
import { splitWalletsWith } from './application/wallet/split-wallets.ts';
import { transferWith } from './application/wallet/transfer.ts';
import type { PricingRule } from './domain/campaigns/pricing.ts';
import type { Random } from './domain/holds/plan.ts';
import type { AnnouncementDraft } from './ports/announcements/announcements.ts';
import type { ExchangeVerifier } from './ports/verifier.ts';

export interface ExchangeConfig {
  readonly pricing: PricingRule;
  readonly tasks: TaskPolicy;
  readonly trust: TrustPolicy;
  readonly recheck: RecheckPolicy & { readonly spreadMs: number; readonly tickLimit: number };
  readonly payouts: PayoutPolicy;
  readonly notifications: boolean;
}

export interface ExchangeDeps {
  readonly db: Database;
  readonly verifier: ExchangeVerifier;
  readonly clock: Clock;
  readonly random: Random;
}

export interface CampaignRequest {
  readonly advertiserUserId: string;
  readonly platform: Platform;
  readonly title: string;
  readonly endsAt: number | null;
  readonly targets: readonly TargetRequest[];
}

export const createExchange = (config: ExchangeConfig, deps: ExchangeDeps) => {
  const { db, verifier, clock } = deps;
  const notifierOf = config.notifications
    ? (tx: Transaction) => drizzleNotifier(tx, () => clock.now())
    : () => silentNotifier;
  const unitOfWork = <Scope>(scopeOf: (tx: Transaction) => Scope) =>
    drizzleUnitOfWork(db, scopeOf, notifierOf);
  const inbox = drizzleInbox(db);
  const announcements = drizzleAnnouncements(db);
  const campaignDeps: CampaignDeps = {
    unitOfWork: unitOfWork((tx: Transaction) => ({
      campaigns: drizzleCampaignRepository(tx),
      activity: drizzleCampaignActivity(tx),
    })),
    clock,
    pricing: config.pricing,
  };
  const taskDeps: TaskDeps = {
    reader: drizzleTaskReader(db),
    unitOfWork: unitOfWork((tx: Transaction) => ({
      tasks: drizzleTaskStore(tx),
      holds: drizzleHoldRepository(tx),
    })),
    verifier,
    clock,
    random: deps.random,
    policy: config.tasks,
  };
  const resolve = resolveTargetsWith({ verifier, accounts: drizzlePlatformAccountIds(db) });
  const create = createCampaignWith(campaignDeps);
  const edit = editCampaignWith(campaignDeps);
  const read = readCampaignsWith(campaignDeps);
  const insights = drizzleCampaignInsights(db);
  const lifecycle = lifecycleWith(campaignDeps);
  const trust = trustWith({
    unitOfWork: unitOfWork((tx: Transaction) => ({ trust: drizzleTrustStore(tx) })),
    clock,
    policy: config.trust,
  });
  const recheck = recheckWith({
    holds: drizzleHoldReader(db),
    tasks: taskDeps.reader,
    unitOfWork: taskDeps.unitOfWork,
    verifier,
    clock,
    random: deps.random,
    policy: config.recheck,
    recordStrike: trust.recordStrike,
    settleCampaign: async (id) => {
      const closed = await lifecycle.close(id);
      return closed.ok ? closed : lifecycle.complete(id);
    },
  });
  const sweep = sweepReservationsWith(taskDeps);

  return {
    pricing: config.pricing,
    campaigns: {
      ...lifecycle,
      ...read,
      ...insights,
      fund: fundCampaignWith(campaignDeps),
      create: async (request: CampaignRequest) => {
        const targets = await resolve(request.platform, request.targets);
        return targets.ok ? create({ ...request, targets: targets.value }) : targets;
      },
      edit: async (
        id: string,
        owner: string,
        request: Omit<CampaignRequest, 'advertiserUserId'>,
      ) => {
        const targets = await resolve(request.platform, request.targets);
        return targets.ok
          ? edit(id, owner, {
              title: request.title,
              endsAt: request.endsAt,
              targets: targets.value,
            })
          : targets;
      },
    },
    tasks: {
      ...readTasksWith(taskDeps),
      reserve: reserveTaskWith(taskDeps),
      submit: submitTaskWith(taskDeps),
      cancel: cancelReservationWith(taskDeps),
      sweep,
    },
    holds: {
      ...recheck,
      tick: tickWith({
        sweepReservations: sweep,
        endCampaigns: lifecycle.endDue,
        duePerformers: recheck.duePerformers,
        random: deps.random,
        spreadMs: config.recheck.spreadMs,
        limit: config.recheck.tickLimit,
      }),
    },
    trust,
    payouts: payoutsWith({
      unitOfWork: unitOfWork((tx: Transaction) => ({
        trust: drizzleTrustStore(tx),
        payouts: drizzlePayoutStore(tx),
      })),
      clock,
      policy: config.payouts,
    }),
    notifications: {
      list: (userId: string, limit: number, before?: string) => inbox.list(userId, limit, before),
      unread: (userId: string) => inbox.unread(userId),
      markRead: (userId: string, id: string) => inbox.markRead(userId, id, clock.now()),
      markAllRead: (userId: string) => inbox.markAllRead(userId, clock.now()),
    },
    announcements: {
      live: () => announcements.live(),
      shownTo: (userId: string) => announcements.shownTo(userId),
      dismiss: (userId: string, id: string) => announcements.dismiss(userId, id, clock.now()),
      publish: (draft: AnnouncementDraft) => announcements.publish(draft, clock.now()),
      retire: () => announcements.retire(clock.now()),
    },
    ops: drizzleOpsReader(db),
    reconcile: reconcileWith({ invariants: drizzleInvariants(db), clock }),
    users: drizzleUserDirectory(db),
    wallet: {
      ...drizzleWalletReader(db),
      transfer: transferWith(unitOfWork((tx: Transaction) => ({ trust: drizzleTrustStore(tx) }))),
      split: splitWalletsWith({
        reader: drizzleLegacyWalletReader(db),
        unitOfWork: unitOfWork((tx: Transaction) => ({ legacy: drizzleLegacyWallets(tx) })),
      }),
    },
    openWork: drizzleOpenTaskWork(db),
  };
};

export type Exchange = ReturnType<typeof createExchange>;
