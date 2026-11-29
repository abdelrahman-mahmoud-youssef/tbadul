import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { decideAfterCheck, type DecisionPolicy, type Verdict } from './decide.ts';
import { openHold, type Hold, type TargetKind } from './hold.ts';

const hour = 3_600_000;
const day = 24 * hour;
const start = Date.UTC(2026, 0, 1);

const policy = (outageRelease: 'release' | 'hold'): DecisionPolicy => ({
  extensionStepMs: day,
  maxExtensionMs: 14 * day,
  backoffMs: hour,
  outageRelease,
});

const holdOf = (kind: TargetKind = 'follow'): Hold =>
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
  );

const hold = holdOf();
const gate = hold.endsAt;
const cap = hold.endsAt + 14 * day;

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

const times = fc.integer({ min: start, max: cap + 30 * day });
const policies = fc.constantFrom(policy('release'), policy('hold'));
const kinds = fc.constantFrom<TargetKind>('follow', 'like', 'comment');

describe('decideAfterCheck', () => {
  it('never reverses on a source error, an unfinished list or a single private answer', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constantFrom<Verdict>({ kind: 'source_error' }, { kind: 'private' }),
          fc.record({
            kind: fc.constant('not_following' as const),
            listExhausted: fc.constant(false),
            confirmed: fc.boolean(),
          }),
        ),
        fc.integer({ min: start, max: cap - 1 }),
        policies,
        kinds,
        (verdict, now, chosen, kind) => {
          expect(decideAfterCheck(holdOf(kind), verdict, now, chosen).kind).not.toBe('reverse');
        },
      ),
    );
  });

  it('reverses on not_following only when it was confirmed and the list was read to its end', () => {
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.boolean(),
        times,
        policies,
        kinds,
        (listExhausted, confirmed, now, chosen, kind) => {
          const decision = decideAfterCheck(
            holdOf(kind),
            { kind: 'not_following', listExhausted, confirmed },
            now,
            chosen,
          );
          expect(decision.kind === 'reverse').toBe(listExhausted && confirmed);
        },
      ),
    );
  });

  it('treats an unconfirmed negative as no answer: it waits, records the check, never reverses', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.record({
            kind: fc.constant('not_following' as const),
            listExhausted: fc.boolean(),
            confirmed: fc.constant(false),
          }),
          fc.record({ kind: fc.constant('not_found' as const), confirmed: fc.constant(false) }),
        ),
        fc.integer({ min: start, max: cap - 1 }),
        policies,
        kinds,
        (verdict, now, chosen, kind) => {
          expect(decideAfterCheck(holdOf(kind), verdict, now, chosen)).toMatchObject({
            kind: 'continue',
            recordsCheck: true,
          });
        },
      ),
    );
  });

  it('names the reversal after the kind of target', () => {
    const reasonFor = (kind: TargetKind) =>
      decideAfterCheck(
        holdOf(kind),
        { kind: 'not_following', listExhausted: true, confirmed: true },
        gate,
        policy('release'),
      );

    expect(reasonFor('follow')).toEqual({ kind: 'reverse', reason: 'unfollowed' });
    expect(reasonFor('like')).toEqual({ kind: 'reverse', reason: 'unliked' });
    expect(reasonFor('comment')).toEqual({ kind: 'reverse', reason: 'comment_removed' });
  });

  it('releases only on a conclusive answer at the gate or on the outage cap', () => {
    fc.assert(
      fc.property(verdicts, times, policies, (verdict, now, chosen) => {
        const decision = decideAfterCheck(hold, verdict, now, chosen);
        if (decision.kind !== 'release') return;
        if (decision.reason === 'verified') {
          expect(verdict.kind === 'verified' && now >= gate).toBe(true);
        } else {
          expect(chosen.outageRelease).toBe('release');
          expect(now >= cap).toBe(true);
          expect(['source_error', 'not_following', 'not_found']).toContain(verdict.kind);
        }
      }),
    );
  });

  it('keeps waiting past the cap under the hold policy, however long the outage', () => {
    const decision = decideAfterCheck(
      hold,
      { kind: 'source_error' },
      cap + 365 * day,
      policy('hold'),
    );

    expect(decision).toMatchObject({ kind: 'continue', recordsCheck: false });
  });

  it('releases after the outage cap under the release policy', () => {
    expect(decideAfterCheck(hold, { kind: 'source_error' }, cap, policy('release'))).toEqual({
      kind: 'release',
      reason: 'unverified_cap',
    });
  });

  it('keeps a verified answer before the gate waiting and moves to the next planned check', () => {
    const decision = decideAfterCheck(hold, { kind: 'verified' }, start + hour, policy('release'));

    expect(decision).toMatchObject({ kind: 'continue', recordsCheck: true });
    if (decision.kind === 'continue') {
      expect(decision.hold.checksDone).toBe(1);
      expect(hold.plannedChecks).toContain(decision.hold.nextCheckAt);
    }
  });

  it('records no check and changes no balance-bearing field on a source error', () => {
    const decision = decideAfterCheck(
      hold,
      { kind: 'source_error' },
      start + day,
      policy('release'),
    );

    expect(decision).toMatchObject({ kind: 'continue', recordsCheck: false });
    if (decision.kind === 'continue') {
      expect(decision.hold).toEqual({ ...hold, nextCheckAt: start + day + hour });
    }
  });

  it('extends a private hold a step at a time and reverses as unverifiable at the cap', () => {
    const first = decideAfterCheck(hold, { kind: 'private' }, gate, policy('release'));
    const last = decideAfterCheck(hold, { kind: 'private' }, cap, policy('release'));

    expect(first).toMatchObject({
      kind: 'continue',
      hold: { blockedReason: 'private', extendedUntil: gate + day, nextCheckAt: gate + day },
    });
    expect(last).toEqual({ kind: 'reverse', reason: 'unverifiable' });
  });

  it('clears the private block once the list is public again', () => {
    const blocked = decideAfterCheck(hold, { kind: 'private' }, gate - hour, policy('release'));
    if (blocked.kind !== 'continue') throw new Error('expected to keep waiting');

    const cleared = decideAfterCheck(
      blocked.hold,
      { kind: 'verified' },
      gate - 1,
      policy('release'),
    );

    expect(cleared).toMatchObject({ kind: 'continue', hold: { blockedReason: null } });
  });

  it('never both releases and reverses: the decision is one of three exclusive kinds', () => {
    fc.assert(
      fc.property(verdicts, times, policies, kinds, (verdict, now, chosen, kind) => {
        const decision = decideAfterCheck(holdOf(kind), verdict, now, chosen);
        expect(['continue', 'release', 'reverse']).toContain(decision.kind);
        if (decision.kind === 'continue') {
          expect(decision.hold.state).toBe('holding');
          expect(decision.hold.nextCheckAt).toBeGreaterThan(0);
        }
      }),
    );
  });

  it('reverses with account_gone only on a confirmed missing account, at any time', () => {
    fc.assert(
      fc.property(fc.boolean(), times, policies, (confirmed, now, chosen) => {
        const decision = decideAfterCheck(hold, { kind: 'not_found', confirmed }, now, chosen);
        if (confirmed) expect(decision).toEqual({ kind: 'reverse', reason: 'account_gone' });
        else expect(decision.kind).not.toBe('reverse');
      }),
    );
  });
});
