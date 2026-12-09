export type WalletKind = 'campaign' | 'earnings';

export const campaignBalanceOf = (userId: string) => ({ kind: 'user_campaign', userId }) as const;

export const earningsOf = (userId: string) => ({ kind: 'user_earnings', userId }) as const;

export const pendingEarningsOf = (userId: string) =>
  ({ kind: 'user_earnings_pending', userId }) as const;

export const walletAccountOf = (wallet: WalletKind, userId: string) =>
  wallet === 'campaign' ? campaignBalanceOf(userId) : earningsOf(userId);

export const splitEntryKind = 'wallet_split';

export const legacyEntryWallets: Readonly<Record<string, WalletKind>> = {
  adjust: 'campaign',
  fund: 'campaign',
  cancel_refund: 'campaign',
  sweep: 'campaign',
  release: 'earnings',
  payout_request: 'earnings',
  payout_fail: 'earnings',
};

export interface LegacyBalances {
  readonly walletMinor: bigint;
  readonly pendingMinor: bigint;
  readonly campaignFlowMinor: bigint;
}

export interface WalletSplit {
  readonly campaignMinor: bigint;
  readonly earningsMinor: bigint;
  readonly pendingMinor: bigint;
}

const clamp = (value: bigint, low: bigint, high: bigint) =>
  value < low ? low : value > high ? high : value;

export const splitOf = (legacy: LegacyBalances): WalletSplit => {
  const campaignMinor = clamp(legacy.campaignFlowMinor, 0n, legacy.walletMinor);
  return {
    campaignMinor,
    earningsMinor: legacy.walletMinor - campaignMinor,
    pendingMinor: legacy.pendingMinor,
  };
};

export interface LegacyLine {
  readonly id: string;
  readonly account: 'wallet' | 'pending';
  readonly kind: string;
  readonly minor: bigint;
}

export interface LegacyState {
  readonly balances: LegacyBalances;
  readonly unknownKinds: readonly string[];
  readonly splitBefore: boolean;
  readonly lastId: string | undefined;
}

const sum = (lines: readonly LegacyLine[]) => lines.reduce((total, line) => total + line.minor, 0n);

export const legacyStateOf = (lines: readonly LegacyLine[]): LegacyState => {
  const wallet = lines.filter((line) => line.account === 'wallet');
  const lastSplit = wallet.findLastIndex((line) => line.kind === splitEntryKind);
  const since = wallet.slice(lastSplit + 1);
  return {
    balances: {
      walletMinor: sum(wallet),
      pendingMinor: sum(lines.filter((line) => line.account === 'pending')),
      campaignFlowMinor: sum(since.filter((line) => legacyEntryWallets[line.kind] === 'campaign')),
    },
    unknownKinds: [
      ...new Set(
        since.map((line) => line.kind).filter((kind) => legacyEntryWallets[kind] === undefined),
      ),
    ],
    splitBefore: lines.some((line) => line.kind === splitEntryKind),
    lastId: lines.at(-1)?.id,
  };
};
