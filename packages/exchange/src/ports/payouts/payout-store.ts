export const payoutChannels = [
  'vodafone_cash',
  'etisalat_cash',
  'orange_cash',
  'bank_wallet',
  'bank_account',
] as const;
export type PayoutChannel = (typeof payoutChannels)[number];

export type PayoutState = 'requested' | 'settled' | 'failed';

export interface Payout {
  readonly id: string;
  readonly userId: string;
  readonly amountMinor: bigint;
  readonly state: PayoutState;
  readonly channel: PayoutChannel;
  readonly destination: string;
  readonly firstWithdrawal: boolean;
  readonly createdAt: number;
  readonly decidedAt: number | null;
  readonly reference: string | null;
  readonly failureReason: string | null;
  readonly version: number;
}

export interface Destination {
  readonly id: string;
  readonly createdAt: number;
}

export interface NewPayout {
  readonly id: string;
  readonly userId: string;
  readonly amountMinor: bigint;
  readonly channel: PayoutChannel;
  readonly destinationId: string;
  readonly firstWithdrawal: boolean;
  readonly at: number;
}

export type Decision =
  | { readonly state: 'settled'; readonly reference: string }
  | { readonly state: 'failed'; readonly reason: string };

export interface PayoutListFilter {
  readonly userId?: string;
  readonly state?: PayoutState;
  readonly limit: number;
  readonly before?: string;
}

export interface PayoutStore {
  newId(): Promise<string>;
  destination(
    userId: string,
    channel: PayoutChannel,
    value: string,
    at: number,
  ): Promise<Destination>;
  open(userId: string): Promise<Payout | undefined>;
  hasAny(userId: string): Promise<boolean>;
  insert(payout: NewPayout): Promise<Payout>;
  lock(id: string): Promise<Payout | undefined>;
  decide(payout: Payout, decision: Decision, actorUserId: string, at: number): Promise<Payout>;
  list(filter: PayoutListFilter): Promise<readonly Payout[]>;
  find(id: string): Promise<Payout | undefined>;
}

export interface PayoutScope {
  readonly payouts: PayoutStore;
}
