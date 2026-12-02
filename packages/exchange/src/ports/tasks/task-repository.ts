import type { Platform } from '@engagement-exchange/verification';
import type { ReversalRecord } from '../../domain/tasks/eligibility.ts';
import type {
  HoldState,
  ResolutionReason,
  ReversalReason,
  TargetKind,
} from '../../domain/holds/hold.ts';
import type {
  Performer,
  Reservation,
  ReservationState,
  TaskTarget,
} from '../../domain/tasks/reservation.ts';
import type { HoldRepository } from '../holds/hold-repository.ts';

export interface FeedFilter {
  readonly userId: string;
  readonly kind?: TargetKind;
  readonly platform?: Platform;
  readonly sort?: 'fair' | 'reward';
  readonly limit: number;
  readonly now: number;
}

export interface ReservationListFilter {
  readonly userId: string;
  readonly state?: ReservationState;
  readonly limit: number;
  readonly before?: string;
}

export interface HoldView {
  readonly state: HoldState;
  readonly endsAt: number;
  readonly resolutionReason: ResolutionReason | null;
}

export interface ReservationView extends Reservation {
  readonly target: TaskTarget;
  readonly hold: HoldView | null;
}

export type PerformerRef = { readonly claimId: string } | { readonly linkedAccountId: string };

export interface TaskReader {
  feed(filter: FeedFilter): Promise<readonly TaskTarget[]>;
  target(id: string): Promise<TaskTarget | undefined>;
  performer(userId: string, ref: PerformerRef): Promise<Performer | undefined>;
  platformAccountsOf(userId: string): Promise<readonly string[]>;
  completedSince(platformAccountId: string, since: number): Promise<number>;
  reversalsSince(userId: string, since: number): Promise<ReversalRecord>;
  reservation(id: string): Promise<ReservationView | undefined>;
  reservations(filter: ReservationListFilter): Promise<readonly ReservationView[]>;
}

export interface ReservationDraft {
  readonly targetId: string;
  readonly userId: string;
  readonly linkedAccountId: string;
  readonly performerPlatformAccountId: string;
  readonly reservedAt: number;
  readonly expiresAt: number;
}

export interface TaskCheckRecord {
  readonly reservationId: string;
  readonly purpose: 'submit' | 'recheck' | 'gate' | 'spot';
  readonly kind: 'follows' | 'liked';
  readonly outcome: 'verified' | 'not_following' | 'private' | 'not_found' | 'inconclusive';
  readonly source: string | null;
  readonly listExhausted: boolean | null;
  readonly pagesRead: number | null;
  readonly checkedAt: number;
}

export type Settlement =
  { readonly state: 'released' } | { readonly state: 'reversed'; readonly reason: ReversalReason };

export interface TaskStore {
  lockUser(userId: string): Promise<void>;
  openCount(userId: string): Promise<number>;
  hasLive(userId: string, targetId: string): Promise<boolean>;
  expireOverdue(targetId: string, now: number): Promise<void>;
  lockCampaign(campaignId: string): Promise<TaskTarget['campaignState'] | undefined>;
  takeSlot(targetId: string): Promise<boolean>;
  insert(draft: ReservationDraft): Promise<Reservation>;
  exclude(targetId: string, platformAccountId: string, at: number): Promise<void>;
  lock(id: string): Promise<Reservation | undefined>;
  markHeld(reservation: Reservation): Promise<Reservation>;
  defer(reservation: Reservation, nextSubmitAt: number): Promise<Reservation>;
  release(reservation: Reservation, state: 'cancelled' | 'expired'): Promise<Reservation>;
  settle(reservation: Reservation, settlement: Settlement): Promise<Reservation>;
  recordCheck(check: TaskCheckRecord): Promise<string>;
  sweepExpired(
    now: number,
    limit: number,
  ): Promise<readonly { readonly id: string; readonly userId: string }[]>;
}

export interface TaskScope {
  readonly tasks: TaskStore;
  readonly holds: HoldRepository;
}
