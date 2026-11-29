import type { ClaimId } from '../domain/ids.ts';

export interface OpenTaskWork {
  exists(claimId: ClaimId): Promise<boolean>;
}
