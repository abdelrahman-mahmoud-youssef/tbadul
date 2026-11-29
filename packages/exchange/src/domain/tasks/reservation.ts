import type { Currency } from '@engagement-exchange/ledger';
import type { Platform } from '@engagement-exchange/verification';
import type { CampaignState } from '../campaigns/campaign.ts';
import type { ReversalReason, TargetKind } from '../holds/hold.ts';

export const reservationStates = [
  'reserved',
  'held',
  'released',
  'reversed',
  'expired',
  'cancelled',
] as const;
export type ReservationState = (typeof reservationStates)[number];

export interface Reservation {
  readonly id: string;
  readonly targetId: string;
  readonly userId: string;
  readonly linkedAccountId: string;
  readonly performerPlatformAccountId: string;
  readonly state: ReservationState;
  readonly reservedAt: number;
  readonly expiresAt: number;
  readonly nextSubmitAt: number | null;
  readonly failedSubmits: number;
  readonly reversalReason: ReversalReason | null;
  readonly version: number;
}

export interface TargetAccount {
  readonly platformAccountId: string;
  readonly externalId: string;
  readonly numericId: string | null;
  readonly handle: string | null;
}

export interface TaskTarget {
  readonly id: string;
  readonly campaignId: string;
  readonly campaignState: CampaignState;
  readonly advertiserUserId: string;
  readonly kind: TargetKind;
  readonly platform: Platform;
  readonly currency: Currency;
  readonly account: TargetAccount | null;
  readonly contentId: string | null;
  readonly contentUrl: string | null;
  readonly rewardMinor: bigint;
  readonly feeMinor: bigint;
  readonly slotsOpen: number;
}

export interface Performer {
  readonly linkedAccountId: string;
  readonly userId: string;
  readonly platform: Platform;
  readonly platformAccountId: string;
  readonly externalId: string;
  readonly numericId: string | null;
  readonly handle: string | null;
  readonly followingVisible: boolean | null;
  readonly likesVisible: boolean | null;
  readonly followingCount: number | null;
}

export const submittable = (reservation: Reservation, now: number): boolean =>
  reservation.state === 'reserved' && reservation.expiresAt > now;
