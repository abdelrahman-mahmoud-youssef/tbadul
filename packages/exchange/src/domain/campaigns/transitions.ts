import type { Result } from '@engagement-exchange/verification';
import { budgetOf, type Campaign, type CampaignState } from './campaign.ts';

type TransitionError =
  { readonly kind: 'invalid_state'; readonly state: CampaignState } | { readonly kind: 'ended' };

const ok = (value: Campaign): Transition => ({ ok: true, value });

const err = (error: TransitionError): Transition => ({ ok: false, error });

export type Transition = Result<Campaign, TransitionError>;

const allowed: Readonly<Record<CampaignState, readonly CampaignState[]>> = {
  draft: ['active', 'cancelled'],
  active: ['paused', 'cancelling', 'completed', 'suspended'],
  paused: ['active', 'cancelling', 'suspended'],
  suspended: ['active', 'cancelling'],
  cancelling: ['cancelled'],
  cancelled: [],
  completed: [],
};

export const canMove = (from: CampaignState, to: CampaignState): boolean =>
  allowed[from].includes(to);

const move = (
  campaign: Campaign,
  to: CampaignState,
  changes: Partial<Campaign> = {},
): Transition =>
  canMove(campaign.state, to)
    ? ok({ ...campaign, ...changes, state: to })
    : err({ kind: 'invalid_state', state: campaign.state });

const beforeEnd = (campaign: Campaign, now: number): boolean =>
  campaign.endsAt === null || campaign.endsAt > now;

export const fund = (campaign: Campaign, now: number): Transition =>
  beforeEnd(campaign, now)
    ? move(campaign, 'active', { budgetMinor: budgetOf(campaign.targets), fundedAt: now })
    : err({ kind: 'ended' });

export const discard = (campaign: Campaign, now: number): Transition =>
  move(campaign, 'cancelled', { cancelledAt: now });

export const pause = (campaign: Campaign): Transition => move(campaign, 'paused');

export const resume = (campaign: Campaign, now: number): Transition =>
  beforeEnd(campaign, now) ? move(campaign, 'active') : err({ kind: 'ended' });

export const suspend = (campaign: Campaign, reason: string): Transition =>
  move(campaign, 'suspended', { suspendedReason: reason });

export const lift = (campaign: Campaign, now: number): Transition =>
  beforeEnd(campaign, now)
    ? move(campaign, 'active', { suspendedReason: null })
    : err({ kind: 'ended' });

export const beginCancel = (campaign: Campaign): Transition =>
  move(campaign, 'cancelling', {
    targets: campaign.targets.map((target) => ({ ...target, slotsTotal: target.slotsTaken })),
  });

export const close = (campaign: Campaign, now: number): Transition =>
  move(campaign, 'cancelled', { cancelledAt: now });

export const complete = (campaign: Campaign): Transition => {
  const full = campaign.targets.every((target) => target.slotsTaken === target.slotsTotal);
  return full ? move(campaign, 'completed') : err({ kind: 'invalid_state', state: campaign.state });
};
