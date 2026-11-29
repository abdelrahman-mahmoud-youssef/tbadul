import type { Currency } from '@engagement-exchange/ledger';
import type { Platform } from '@engagement-exchange/verification';
import type { TargetKind } from '../holds/hold.ts';

export const campaignStates = [
  'draft',
  'active',
  'paused',
  'cancelling',
  'cancelled',
  'completed',
  'suspended',
] as const;
export type CampaignState = (typeof campaignStates)[number];

export interface Pricing {
  readonly rewardMinor: bigint;
  readonly feeMinor: bigint;
}

export interface TargetDraft extends Pricing {
  readonly kind: TargetKind;
  readonly targetAccountId: string | null;
  readonly contentId: string | null;
  readonly contentUrl: string | null;
  readonly companionOfIndex: number | null;
  readonly slotsTotal: number;
}

export interface Target extends Pricing {
  readonly id: string;
  readonly kind: TargetKind;
  readonly targetAccountId: string | null;
  readonly contentId: string | null;
  readonly contentUrl: string | null;
  readonly companionOfTargetId: string | null;
  readonly slotsTotal: number;
  readonly slotsTaken: number;
}

export interface CampaignDraft {
  readonly advertiserUserId: string;
  readonly platform: Platform;
  readonly title: string;
  readonly currency: Currency;
  readonly endsAt: number | null;
  readonly targets: readonly TargetDraft[];
}

export interface Campaign {
  readonly id: string;
  readonly advertiserUserId: string;
  readonly platform: Platform;
  readonly title: string;
  readonly state: CampaignState;
  readonly currency: Currency;
  readonly budgetMinor: bigint | null;
  readonly fundedAt: number | null;
  readonly endsAt: number | null;
  readonly cancelledAt: number | null;
  readonly suspendedReason: string | null;
  readonly version: number;
  readonly createdAt: number;
  readonly targets: readonly Target[];
}

export const priceOf = (pricing: Pricing): bigint => pricing.rewardMinor + pricing.feeMinor;

export const budgetOf = (targets: readonly (Pricing & { readonly slotsTotal: number })[]): bigint =>
  targets.reduce((sum, target) => sum + priceOf(target) * BigInt(target.slotsTotal), 0n);

export const openCapacityOf = (targets: readonly Target[]): bigint =>
  targets.reduce(
    (sum, target) => sum + priceOf(target) * BigInt(target.slotsTotal - target.slotsTaken),
    0n,
  );
