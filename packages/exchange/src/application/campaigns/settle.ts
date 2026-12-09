import type { Ledger } from '@engagement-exchange/ledger';
import { err, ok, type Result } from '@engagement-exchange/verification';
import type { Campaign } from '../../domain/campaigns/campaign.ts';
import { campaignBalanceOf } from '../../domain/wallet/wallets.ts';
import { close, type Transition } from '../../domain/campaigns/transitions.ts';
import type { CampaignScope } from '../../ports/campaigns/campaign-repository.ts';
import type { CampaignError } from './deps.ts';

type Scope = CampaignScope & { readonly ledger: Ledger };

export const transitioned = (transition: Transition): Result<Campaign, CampaignError> =>
  transition.ok ? ok(transition.value) : err(transition.error);

export const owned = async (
  scope: Scope,
  id: string,
  owner: string | undefined,
): Promise<Result<Campaign, CampaignError>> => {
  const campaign = await scope.campaigns.lock(id);
  return campaign === undefined || (owner !== undefined && campaign.advertiserUserId !== owner)
    ? err({ kind: 'not_found' })
    : ok(campaign);
};

export const sweepEscrow = async (scope: Scope, campaign: Campaign): Promise<void> => {
  const escrow = { kind: 'campaign_escrow', campaignId: campaign.id } as const;
  const left = await scope.ledger.balanceOf(escrow, campaign.currency);
  if (left.minor === 0n) return;
  await scope.ledger.postEntry({
    idempotencyKey: `sweep:${campaign.id}`,
    kind: 'sweep',
    ref: { type: 'campaign', id: campaign.id },
    currency: campaign.currency,
    postings: [
      { account: escrow, minor: -left.minor },
      { account: campaignBalanceOf(campaign.advertiserUserId), minor: left.minor },
    ],
  });
};

export const closeWhenIdle = async (
  scope: Scope,
  campaign: Campaign,
  now: number,
): Promise<Campaign> => {
  const open = await scope.activity.open(campaign.id);
  if (open.reserved + open.holding > 0) return campaign;
  const closed = close(campaign, now);
  if (!closed.ok) return campaign;
  await sweepEscrow(scope, campaign);
  return scope.campaigns.save(closed.value);
};
