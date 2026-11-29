import type { Hold, PlannedHold } from '../../domain/holds/hold.ts';

export interface HoldRepository {
  insert(hold: PlannedHold): Promise<Hold>;
}
