import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Verdict } from './decide.ts';
import { openHold, resolve, type Hold, type TargetKind } from './hold.ts';
import { decideSpot, outcomeOf, spotAfterRelease, violationOf, type SpotPolicy } from './spot.ts';

const hour = 3_600_000;
const day = 24 * hour;
const start = Date.UTC(2026, 0, 1);
const policy: SpotPolicy = { rate: 0.05, windowMs: 30 * day, backoffMs: 6 * hour };

const releasedHold = (kind: TargetKind): Hold =>
  resolve(
    openHold(
      {
        id: 'h',
        reservationId: 'r',
        userId: 'u',
        campaignId: 'c',
        targetId: 't',
        kind,
        performerPlatformAccountId: 'p',
        rewardMinor: 500n,
        feeMinor: 100n,
        startsAt: start,
      },
      { holdPeriodMs: 7 * day, checkCount: 2, minGapMs: 12 * hour },
      () => 0.5,
    ),
    'released',
    'verified',
    start + 7 * day,
  );

const verdicts: fc.Arbitrary<Verdict> = fc.oneof(
  fc.constant<Verdict>({ kind: 'verified' }),
  fc.record({
    kind: fc.constant('not_following' as const),
    listExhausted: fc.boolean(),
    confirmed: fc.boolean(),
  }),
  fc.constant<Verdict>({ kind: 'private' }),
  fc.record({ kind: fc.constant('not_found' as const), confirmed: fc.boolean() }),
  fc.constant<Verdict>({ kind: 'source_error' }),
);

const kinds = fc.constantFrom<TargetKind>('follow', 'like', 'comment');
const afterRelease = fc.integer({ min: start + 7 * day, max: start + 60 * day });

const settled = (verdict: Verdict): boolean =>
  verdict.kind === 'not_following' && verdict.listExhausted && verdict.confirmed;

describe('spot checks', () => {
  it('find a violation only in a confirmed negative read to the end of the list', () => {
    fc.assert(
      fc.property(kinds, verdicts, afterRelease, (kind, verdict, now) => {
        const decision = decideSpot(releasedHold(kind), verdict, now, policy);
        const violation = decision.kind === 'done' ? decision.violation : undefined;
        expect(violation !== undefined).toBe(settled(verdict));
        expect(violationOf(kind, verdict) !== undefined).toBe(settled(verdict));
      }),
    );
  });

  it('retry a source error, a private answer or an unsettled negative until the window closes', () => {
    fc.assert(
      fc.property(
        kinds,
        verdicts.filter((verdict) => !settled(verdict) && verdict.kind !== 'verified'),
        afterRelease,
        (kind, verdict, now) => {
          const hold = releasedHold(kind);
          const decision = decideSpot(hold, verdict, now, policy);
          if (verdict.kind === 'not_found' && verdict.confirmed) {
            expect(decision).toEqual({ kind: 'done' });
          } else if (now + policy.backoffMs > (hold.resolvedAt ?? 0) + policy.windowMs) {
            expect(decision).toEqual({ kind: 'done' });
          } else {
            expect(decision).toEqual({ kind: 'retry', at: now + policy.backoffMs });
          }
        },
      ),
    );
  });

  it('record nothing for a source error and call an unsettled negative inconclusive', () => {
    fc.assert(
      fc.property(verdicts, (verdict) => {
        const outcome = outcomeOf(verdict);
        if (verdict.kind === 'source_error') expect(outcome).toBeUndefined();
        if (verdict.kind === 'not_following' && !settled(verdict)) {
          expect(outcome).toBe('inconclusive');
        }
        if (verdict.kind === 'not_found' && !verdict.confirmed)
          expect(outcome).toBe('inconclusive');
      }),
    );
  });

  it('always schedule one after a release on the outage policy, and sample the rest at the rate', () => {
    fc.assert(
      fc.property(afterRelease, fc.double({ min: 0, max: 1, maxExcluded: true }), (now, draw) => {
        expect(spotAfterRelease('unverified_cap', now, policy, () => draw)).toBe(
          now + policy.backoffMs,
        );
        const sampled = spotAfterRelease('verified', now, policy, () => draw);
        if (draw < policy.rate) {
          expect(sampled).toBeGreaterThanOrEqual(now);
          expect(sampled).toBeLessThan(now + policy.windowMs);
        } else {
          expect(sampled).toBeNull();
        }
      }),
    );
  });
});
