import type { LegacyLine } from '../../domain/wallet/wallets.ts';

export interface LegacyWalletReader {
  holders(): Promise<readonly string[]>;
}

export interface LegacyWalletScope {
  readonly legacy: { lock(userId: string): Promise<readonly LegacyLine[]> };
}
