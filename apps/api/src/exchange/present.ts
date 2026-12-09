import type {
  AdminPayout,
  AdminPayoutRow,
  Campaign as CampaignBody,
  HoldSummary,
  MoneyJson,
  Payout as PayoutBody,
  Reservation as ReservationBody,
  StatementLine as StatementBody,
  Wallet,
} from '@engagement-exchange/contracts';
import {
  budgetOf,
  type Campaign,
  type Exchange,
  type Hold,
  type Payout,
  type ReservationView,
  type StatementLine,
  type TargetProgress,
  type TaskTarget,
  type WalletSummary,
} from '@engagement-exchange/exchange';
import { iso } from '../http/errors.ts';

export const money = (minor: bigint): MoneyJson => ({
  amountMinor: minor.toString(),
  currency: 'EGP',
});

export const maskDestination = (destination: string): string =>
  `•••• ${destination.replaceAll(/\s/g, '').slice(-3)}`;

const payoutCore = (payout: Payout) => ({
  id: payout.id,
  amount: money(payout.amountMinor),
  state: payout.state,
  channel: payout.channel,
  createdAt: iso(payout.createdAt),
  ...(payout.decidedAt !== null && { decidedAt: iso(payout.decidedAt) }),
  ...(payout.failureReason !== null && { failureReason: payout.failureReason }),
});

export const presentPayout = (payout: Payout): PayoutBody => ({
  ...payoutCore(payout),
  destination: maskDestination(payout.destination),
});

export const presentAdminPayoutRow = (payout: Payout): AdminPayoutRow => ({
  ...presentPayout(payout),
  userId: payout.userId,
  firstWithdrawal: payout.firstWithdrawal,
});

export const presentAdminPayout = (payout: Payout, email: string): AdminPayout => ({
  ...payoutCore(payout),
  destination: payout.destination,
  userId: payout.userId,
  userEmail: email,
  firstWithdrawal: payout.firstWithdrawal,
  ...(payout.reference !== null && { reference: payout.reference }),
});

const none: TargetProgress = { reserved: 0, held: 0, released: 0, reversed: 0 };

export interface CampaignExtras {
  readonly progress: ReadonlyMap<string, TargetProgress>;
  readonly handles: ReadonlyMap<string, string>;
}

export const presentCampaign = (campaign: Campaign, extras: CampaignExtras): CampaignBody => ({
  id: campaign.id,
  platform: campaign.platform,
  title: campaign.title,
  state: campaign.state,
  budget: money(campaign.budgetMinor ?? budgetOf(campaign.targets)),
  ...(campaign.fundedAt !== null && { fundedAt: iso(campaign.fundedAt) }),
  ...(campaign.endsAt !== null && { endsAt: iso(campaign.endsAt) }),
  createdAt: iso(campaign.createdAt),
  targets: campaign.targets.map((target) => {
    const handle = extras.handles.get(target.id);
    return {
      id: target.id,
      kind: target.kind,
      ...(handle !== undefined && { account: handle }),
      ...(target.contentUrl !== null && { contentUrl: target.contentUrl }),
      slotsTotal: target.slotsTotal,
      reward: money(target.rewardMinor),
      fee: money(target.feeMinor),
      progress: {
        ...(extras.progress.get(target.id) ?? none),
        open: target.slotsTotal - target.slotsTaken,
      },
    };
  }),
});

export const presentWallet = (summary: WalletSummary): Wallet => ({
  campaign: money(summary.campaignMinor),
  earnings: money(summary.earningsMinor),
  pending: money(summary.pendingMinor),
  committed: money(summary.committedMinor),
  frozen: summary.frozen,
});

export const presentStatementLine = (line: StatementLine): StatementBody => ({
  id: line.id,
  kind: line.kind,
  amountMinor: line.minor.toString(),
  currency: 'EGP',
  postedAt: iso(line.postedAt),
});

export const presentHold = (hold: Hold): HoldSummary => ({
  id: hold.id,
  targetId: hold.targetId,
  state: hold.state,
  reward: money(hold.rewardMinor),
  startsAt: iso(hold.startsAt),
  endsAt: iso(hold.endsAt),
  ...(hold.resolutionReason !== null && { resolutionReason: hold.resolutionReason }),
});

const targetFields = (target: TaskTarget) => ({
  kind: target.kind,
  ...(target.account?.handle != null && { account: target.account.handle }),
  ...(target.contentUrl !== null && { contentUrl: target.contentUrl }),
  reward: money(target.rewardMinor),
});

export const presentTask = (target: TaskTarget) => ({
  targetId: target.id,
  platform: target.platform,
  slotsOpen: target.slotsOpen,
  ...targetFields(target),
});

export const presentReservation = (view: ReservationView): ReservationBody => ({
  platform: view.target.platform,
  id: view.id,
  targetId: view.targetId,
  state: view.state,
  ...targetFields(view.target),
  reservedAt: iso(view.reservedAt),
  expiresAt: iso(view.expiresAt),
  ...(view.nextSubmitAt !== null && { nextSubmitAt: iso(view.nextSubmitAt) }),
  ...(view.hold !== null && {
    hold: {
      state: view.hold.state,
      endsAt: iso(view.hold.endsAt),
      ...(view.hold.resolutionReason !== null && {
        resolutionReason: view.hold.resolutionReason,
      }),
    },
  }),
  ...(view.reversalReason !== null && { reversalReason: view.reversalReason }),
});

export const nextCursor = (
  items: readonly { readonly id: string }[],
  limit: number,
): { nextCursor?: string } => {
  const last = items.at(-1);
  return items.length === limit && last !== undefined ? { nextCursor: last.id } : {};
};

export const presentWithProgress = async (
  exchange: Exchange,
  campaign: Campaign,
): Promise<CampaignBody> => {
  const [progress, handles] = await Promise.all([
    exchange.campaigns.progress(campaign.id),
    exchange.campaigns.handles(campaign.id),
  ]);
  return presentCampaign(campaign, { progress, handles });
};
