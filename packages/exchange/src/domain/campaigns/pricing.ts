import type { TargetKind } from '../holds/hold.ts';

export interface PricingRule {
  readonly feeRateBps: bigint;
  readonly feeMinMinor: bigint;
  readonly rewardMinMinor: Readonly<Record<TargetKind, bigint>>;
}

const basisPoints = 10_000n;

export const feeFor = (rewardMinor: bigint, rule: PricingRule): bigint => {
  const proportional = (rewardMinor * rule.feeRateBps + basisPoints - 1n) / basisPoints;
  return proportional > rule.feeMinMinor ? proportional : rule.feeMinMinor;
};
