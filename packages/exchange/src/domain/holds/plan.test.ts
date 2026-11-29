import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { planChecks, type PlanPolicy } from './plan.ts';

const hour = 3_600_000;
const start = Date.UTC(2026, 0, 1);

const policies = fc.record({
  holdPeriodMs: fc.integer({ min: 24, max: 24 * 14 }).map((hours) => hours * hour),
  checkCount: fc.integer({ min: 1, max: 6 }),
  minGapMs: fc.integer({ min: 1, max: 24 }).map((hours) => hours * hour),
});

const randoms = fc
  .array(fc.double({ min: 0, max: 1, noNaN: true, maxExcluded: true }), {
    minLength: 8,
    maxLength: 8,
  })
  .map((values) => {
    let index = 0;
    return () => values[index++ % values.length] ?? 0;
  });

describe('planChecks', () => {
  it('keeps every check inside the period, spaced apart, with the gate last', () => {
    fc.assert(
      fc.property(policies, randoms, (policy: PlanPolicy, random) => {
        const plan = planChecks(start, policy, random);
        const gate = start + policy.holdPeriodMs;

        expect(plan.at(-1)).toBe(gate);
        for (const [index, instant] of plan.entries()) {
          expect(instant).toBeGreaterThanOrEqual(start);
          if (index > 0) {
            const gap = instant - (plan[index - 1] ?? 0);
            expect(gap).toBeGreaterThanOrEqual(policy.minGapMs);
          }
        }
        expect(plan.length).toBeLessThanOrEqual(policy.checkCount + 1);
      }),
    );
  });

  it('draws the same plan from the same random sequence', () => {
    const policy = { holdPeriodMs: 168 * hour, checkCount: 2, minGapMs: 12 * hour };
    const sequence = () => {
      const values = [0.3, 0.9];
      let index = 0;
      return () => values[index++] ?? 0;
    };

    expect(planChecks(start, policy, sequence())).toEqual(planChecks(start, policy, sequence()));
  });

  it('skews the checks early in the period', () => {
    const policy = { holdPeriodMs: 168 * hour, checkCount: 1, minGapMs: 12 * hour };

    const [first] = planChecks(start, policy, () => 0.5);

    expect((first ?? 0) - start).toBeLessThan(policy.holdPeriodMs / 2);
  });

  it('plans only the gate when the period is shorter than one gap', () => {
    const policy = { holdPeriodMs: 6 * hour, checkCount: 2, minGapMs: 12 * hour };

    expect(planChecks(start, policy, () => 0.5)).toEqual([start + 6 * hour]);
  });
});
