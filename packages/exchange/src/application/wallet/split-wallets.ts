import type { Posting } from '@engagement-exchange/ledger';
import {
  campaignBalanceOf,
  earningsOf,
  legacyStateOf,
  pendingEarningsOf,
  splitEntryKind,
  splitOf,
} from '../../domain/wallet/wallets.ts';
import type { UnitOfWork } from '../../ports/unit-of-work.ts';
import type { LegacyWalletReader, LegacyWalletScope } from '../../ports/wallet/legacy-wallets.ts';

export interface SplitDeps {
  readonly reader: LegacyWalletReader;
  readonly unitOfWork: UnitOfWork<LegacyWalletScope>;
}

export interface SplitSummary {
  readonly holders: number;
  readonly moved: number;
  readonly refused: readonly string[];
}

type Outcome = 'moved' | 'refused' | 'unchanged';

const leg = (account: Posting['account'], minor: bigint): Posting[] =>
  minor === 0n ? [] : [{ account, minor }];

export const splitWalletsWith = (deps: SplitDeps) => async (): Promise<SplitSummary> => {
  const holders = await deps.reader.holders();
  const outcomes: Outcome[] = [];
  const refused: string[] = [];
  for (const userId of holders) {
    const outcome = await deps.unitOfWork.run(async ({ legacy, ledger }): Promise<Outcome> => {
      const state = legacyStateOf(await legacy.lock(userId));
      if (state.unknownKinds.length > 0) return 'refused';
      const split = splitOf(state.balances);
      const postings = [
        ...leg({ kind: 'user_wallet', userId }, -state.balances.walletMinor),
        ...leg(campaignBalanceOf(userId), split.campaignMinor),
        ...leg(earningsOf(userId), split.earningsMinor),
        ...leg({ kind: 'user_pending', userId }, -split.pendingMinor),
        ...leg(pendingEarningsOf(userId), split.pendingMinor),
      ];
      if (postings.length === 0) return 'unchanged';
      const posted = await ledger.postEntry({
        idempotencyKey: state.splitBefore
          ? `${splitEntryKind}:${userId}:${state.lastId ?? ''}`
          : `${splitEntryKind}:${userId}`,
        kind: splitEntryKind,
        ref: { type: 'user', id: userId },
        currency: 'EGP',
        postings,
      });
      if (!posted.ok) throw new Error(`wallet split for ${userId} failed: ${posted.error.kind}`);
      return posted.value.replayed ? 'unchanged' : 'moved';
    });
    outcomes.push(outcome);
    if (outcome === 'refused') refused.push(userId);
  }
  return {
    holders: holders.length,
    moved: outcomes.filter((outcome) => outcome === 'moved').length,
    refused,
  };
};
