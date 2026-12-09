import { err, ok, type Result } from '@engagement-exchange/verification';
import type { ClaimError } from '../domain/claim-error.ts';
import type { UseCaseDeps } from './deps.ts';
import { findOwnedClaim, type ClaimRef } from './owned-claim.ts';

export type HideLinkedAccount = (
  ref: ClaimRef & { readonly hidden: boolean },
) => Promise<Result<boolean, ClaimError>>;

export const hideLinkedAccountWith =
  (deps: UseCaseDeps): HideLinkedAccount =>
  async (ref) => {
    const owned = await findOwnedClaim(deps.repository, ref);
    if (!owned.ok) return owned;
    const changed = await deps.repository.setHidden(
      owned.value.id,
      ref.hidden ? deps.clock.now() : null,
    );
    return changed ? ok(ref.hidden) : err({ kind: 'claim_not_found' });
  };
