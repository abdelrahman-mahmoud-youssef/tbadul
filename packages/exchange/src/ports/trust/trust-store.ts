export type StrikeReason =
  'unfollowed_after_hold' | 'unliked_after_hold' | 'comment_removed_after_hold' | 'admin';

export interface StrikeRecord {
  readonly userId: string;
  readonly reservationId: string;
  readonly reason: StrikeReason;
  readonly taskCheckId: string | null;
  readonly at: number;
}

export interface Strike {
  readonly id: string;
  readonly reason: StrikeReason;
  readonly at: number;
}

export interface Freeze {
  readonly id: string;
  readonly reason: string;
  readonly at: number;
}

export interface TrustStore {
  lockUser(userId: string): Promise<void>;
  recordStrike(strike: StrikeRecord): Promise<boolean>;
  strikesSince(userId: string, since: number): Promise<number>;
  freeze(userId: string, reason: string, at: number): Promise<boolean>;
  lift(userId: string, liftedBy: string, at: number): Promise<boolean>;
  strikes(userId: string): Promise<readonly Strike[]>;
  activeFreeze(userId: string): Promise<Freeze | undefined>;
}

export interface TrustScope {
  readonly trust: TrustStore;
}
