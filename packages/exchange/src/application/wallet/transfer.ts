import { err, ok, type Result } from '@engagement-exchange/verification';
import { campaignBalanceOf, earningsOf } from '../../domain/wallet/wallets.ts';
import type { TrustScope } from '../../ports/trust/trust-store.ts';
import type { UnitOfWork } from '../../ports/unit-of-work.ts';

export interface TransferRequest {
  readonly userId: string;
  readonly amountMinor: bigint;
  readonly key: string;
}

export interface Transferred {
  readonly entryId: string;
  readonly replayed: boolean;
}

export type TransferError =
  | { readonly kind: 'withdrawals_frozen' }
  | {
      readonly kind: 'insufficient_funds';
      readonly requiredMinor: bigint;
      readonly availableMinor: bigint;
    };

export const transferWith =
  (unitOfWork: UnitOfWork<TrustScope>) =>
  (request: TransferRequest): Promise<Result<Transferred, TransferError>> =>
    unitOfWork.run(async ({ trust, ledger }) => {
      await trust.lockUser(request.userId);
      if ((await trust.activeFreeze(request.userId)) !== undefined) {
        return err({ kind: 'withdrawals_frozen' });
      }
      const earnings = earningsOf(request.userId);
      const posted = await ledger.postEntry({
        idempotencyKey: `transfer:${request.userId}:${request.key}`,
        kind: 'transfer',
        ref: { type: 'user', id: request.userId },
        currency: 'EGP',
        actorUserId: request.userId,
        postings: [
          { account: earnings, minor: -request.amountMinor },
          { account: campaignBalanceOf(request.userId), minor: request.amountMinor },
        ],
      });
      if (!posted.ok) {
        const available = await ledger.balanceOf(earnings, 'EGP');
        return err({
          kind: 'insufficient_funds',
          requiredMinor: request.amountMinor,
          availableMinor: available.minor,
        });
      }
      return ok({ entryId: posted.value.id, replayed: posted.value.replayed });
    });
