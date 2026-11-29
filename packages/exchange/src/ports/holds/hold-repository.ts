import type { Hold, PlannedHold } from '../../domain/holds/hold.ts';

export interface VersionedHold {
  readonly hold: Hold;
  readonly version: number;
}

export interface SpotHold extends VersionedHold {
  readonly spotCheckAt: number;
}

export interface PerformerBatch {
  readonly holding: readonly VersionedHold[];
  readonly spot: readonly SpotHold[];
}

export interface HoldReader {
  duePerformers(now: number, limit: number): Promise<readonly string[]>;
  batchOf(performerPlatformAccountId: string, now: number, until: number): Promise<PerformerBatch>;
}

export interface HoldRepository {
  insert(hold: PlannedHold): Promise<Hold>;
  lock(id: string): Promise<VersionedHold | undefined>;
  save(hold: Hold, version: number): Promise<void>;
  scheduleSpot(id: string, at: number | null): Promise<void>;
}
