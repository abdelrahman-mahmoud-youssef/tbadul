export interface PlanPolicy {
  readonly holdPeriodMs: number;
  readonly checkCount: number;
  readonly minGapMs: number;
}

export type Random = () => number;

export const planChecks = (
  startsAt: number,
  policy: PlanPolicy,
  random: Random,
): readonly number[] => {
  const endsAt = startsAt + policy.holdPeriodMs;
  const count = Math.min(policy.checkCount, Math.floor(policy.holdPeriodMs / policy.minGapMs));
  const room = policy.holdPeriodMs - count * policy.minGapMs;
  const offsets = Array.from({ length: count }, () => random() ** 2 * room).sort((a, b) => a - b);
  const instants = offsets.map((offset, index) =>
    Math.floor(startsAt + offset + index * policy.minGapMs),
  );
  return [...instants, endsAt];
};
