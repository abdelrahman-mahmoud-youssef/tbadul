import { describe, expect, it } from 'vitest';
import { failed, type Answer } from '../domain/answer.ts';
import type { SourceError } from '../domain/outcome.ts';
import { fakeSource, hangingUntilAborted, type FakeAnswers } from '../testing/fake-source.ts';
import { followsCheck, likedCheck, listEvidence } from '../testing/fixtures.ts';
import { manualClock } from '../testing/manual-clock.ts';
import { recordingSink } from '../testing/recording-sink.ts';
import { everyKind } from '../testing/orders.ts';
import { verifyPerformerWith, verifyWith } from './chain.ts';

const cost = { unit: 'request', amount: 1 } as const;
const verified: Answer<'follows'> = { outcome: 'verified', evidence: listEvidence, cost };
const notFollowing: Answer<'follows'> = { outcome: 'not_following', evidence: listEvidence, cost };
const privateList: Answer<'follows'> = { outcome: 'private', cost };
const notFound: Answer<'follows'> = { outcome: 'not_found', cost };
const timedOut: SourceError = { kind: 'timeout', message: 'slow' };

const chain = (...sources: FakeAnswers[]) => {
  const fakes = sources.map((answers, index) => fakeSource(`s${index}`, answers));
  const clock = manualClock();
  const measurements = recordingSink();
  const verify = verifyWith({
    sources: everyKind(fakes),
    clock,
    measurements,
    pageCap: 3,
    confirmNotFollowing: false,
  });
  return { verify, fakes, clock, measurements };
};

describe('verify', () => {
  it('falls through a source_error to the next source and keeps both attempts', async () => {
    const { verify, measurements } = chain({ follows: failed(timedOut) }, { follows: verified });
    const verdict = await verify(followsCheck);
    expect(verdict).toMatchObject({ outcome: 'verified', evidence: listEvidence, source: 's1' });
    expect(verdict.attempts.map((a) => [a.source, a.outcome])).toEqual([
      ['s0', 'source_error'],
      ['s1', 'verified'],
    ]);
    expect(verdict.attempts[0]?.error).toEqual(timedOut);
    expect(measurements.attempts).toEqual(verdict.attempts);
  });

  it.each([
    ['not_following', notFollowing],
    ['private', privateList],
    ['not_found', notFound],
  ])('stops at the first source that answers %s', async (outcome, answer) => {
    const { verify, fakes } = chain({ follows: answer }, { follows: verified });
    const verdict = await verify(followsCheck);
    expect(verdict).toMatchObject({ outcome, source: 's0' });
    expect(verdict.attempts).toHaveLength(1);
    expect(fakes[1]?.calls).toEqual([]);
  });

  it('answers source_error with every attempt when all sources fail', async () => {
    const { verify } = chain(
      { follows: failed(timedOut) },
      { follows: failed({ kind: 'http', message: 'bad gateway', httpStatus: 502 }) },
    );
    const verdict = await verify(followsCheck);
    expect(verdict.outcome).toBe('source_error');
    expect(verdict.attempts.map((a) => a.error?.kind)).toEqual(['timeout', 'http']);
  });

  it('skips sources that do not support the check kind', async () => {
    const { verify, fakes } = chain({ follows: verified }, { liked: verified });
    const verdict = await verify(likedCheck);
    expect(verdict).toMatchObject({ outcome: 'verified', source: 's1' });
    expect(fakes[0]?.calls).toEqual([]);
    expect(verdict.attempts).toHaveLength(1);
  });

  it('answers source_error with no attempts when no source serves the check', async () => {
    const { verify } = chain({ follows: verified });
    await expect(verify(likedCheck)).resolves.toEqual({
      outcome: 'source_error',
      check: likedCheck,
      attempts: [],
    });
  });

  it('turns a thrown error into a source_error attempt and continues', async () => {
    const { verify } = chain(
      { follows: () => Promise.reject(new Error('boom')) },
      { follows: verified },
    );
    const verdict = await verify(followsCheck);
    expect(verdict.outcome).toBe('verified');
    expect(verdict.attempts[0]?.error).toEqual({ kind: 'unexpected', message: 'boom' });
  });

  it('measures latency and start time with the clock', async () => {
    const started = 1_700_000_000_000;
    const clock = manualClock(started);
    const slow = fakeSource('slow', {
      follows: () => {
        clock.advance(120);
        return Promise.resolve(verified);
      },
    });
    const verify = verifyWith({
      sources: everyKind([slow]),
      clock,
      measurements: recordingSink(),
      pageCap: 3,
      confirmNotFollowing: false,
    });
    const verdict = await verify(followsCheck);
    expect(verdict.attempts[0]).toMatchObject({ startedAt: started, latencyMs: 120, cost });
  });

  it('omits cost and error from an attempt when the answer has none', async () => {
    const { verify } = chain({ follows: failed({ kind: 'network', message: 'down' }) });
    const verdict = await verify(followsCheck);
    expect(verdict.attempts[0]).not.toHaveProperty('cost');
    const { verify: verify2 } = chain({ follows: verified });
    const verdict2 = await verify2(followsCheck);
    expect(verdict2.attempts[0]).not.toHaveProperty('error');
  });

  it('passes the page cap to sources', async () => {
    let seen: number | undefined;
    const { verify } = chain({
      follows: (_check, context) => {
        seen = context.pageCap;
        return Promise.resolve(verified);
      },
    });
    await verify(followsCheck);
    expect(seen).toBe(3);
  });

  it('propagates a cancellation requested by the caller', async () => {
    const { verify } = chain({ follows: hangingUntilAborted }, { follows: verified });
    const controller = new AbortController();
    const pending = verify(followsCheck, { signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toThrow('aborted');
  });
});

describe('verify with not_following confirmed by a later source', () => {
  const confirming = (...sources: FakeAnswers[]) =>
    verifyWith({
      sources: everyKind(sources.map((answers, index) => fakeSource(`s${index}`, answers))),
      clock: manualClock(),
      measurements: recordingSink(),
      pageCap: 3,
      confirmNotFollowing: true,
    });

  it('answers source_error when the only confirming source cannot match by account id', async () => {
    const verdict = await confirming(
      { follows: notFollowing },
      { follows: failed({ kind: 'unsupported', message: 'no account id in list entries' }) },
    )(followsCheck);
    expect(verdict.outcome).toBe('source_error');
    expect(verdict.attempts.map((a) => [a.source, a.outcome, a.error?.kind])).toEqual([
      ['s0', 'not_following', undefined],
      ['s1', 'source_error', 'unsupported'],
    ]);
  });

  it('answers source_error when the last source says not_following and nobody confirms it', async () => {
    const verdict = await confirming(
      { follows: failed(timedOut) },
      { follows: failed(timedOut) },
      { follows: notFollowing },
    )(followsCheck);
    expect(verdict.outcome).toBe('source_error');
    expect(verdict.attempts.map((a) => a.outcome)).toEqual([
      'source_error',
      'source_error',
      'not_following',
    ]);
  });

  it('lets a single source answer not_following when it is the only one in the order', async () => {
    const verdict = await confirming({ follows: notFollowing })(followsCheck);
    expect(verdict).toMatchObject({ outcome: 'not_following', source: 's0' });
    expect(verdict).not.toHaveProperty('confirmed');
  });

  it('asks a lone source twice on a platform that confirms with the same source', async () => {
    const paused: string[] = [];
    const verdict = await verifyWith({
      sources: everyKind([fakeSource('s0', { follows: notFollowing })]),
      clock: manualClock(),
      measurements: recordingSink(),
      pageCap: 3,
      confirmNotFollowing: true,
      confirmSameSource: new Set(['tiktok'] as const),
      pauseBeforeConfirm: (platform) => {
        paused.push(platform);
        return Promise.resolve();
      },
    })(followsCheck);

    expect(verdict).toMatchObject({ outcome: 'not_following', source: 's0', confirmed: true });
    expect(verdict.attempts).toHaveLength(2);
    expect(paused).toEqual(['tiktok']);
  });

  it('settles not_following once a later source confirms it', async () => {
    const verdict = await confirming(
      { follows: notFollowing },
      { follows: failed({ kind: 'unsupported', message: 'no account id in list entries' }) },
      { follows: notFollowing },
    )(followsCheck);
    expect(verdict).toMatchObject({ outcome: 'not_following', source: 's2', confirmed: true });
  });
});

describe('verify with not_found confirmed by a later source', () => {
  const confirming = (confirmNotFound: boolean, ...sources: FakeAnswers[]) =>
    verifyWith({
      sources: everyKind(sources.map((answers, index) => fakeSource(`s${index}`, answers))),
      clock: manualClock(),
      measurements: recordingSink(),
      pageCap: 3,
      confirmNotFollowing: false,
      confirmNotFound,
    });

  it('settles not_found once a later source confirms it', async () => {
    const verdict = await confirming(
      true,
      { follows: notFound },
      { follows: notFound },
    )(followsCheck);
    expect(verdict).toMatchObject({ outcome: 'not_found', source: 's1', confirmed: true });
  });

  it('does not count a not_following as confirming a not_found', async () => {
    const verdict = await confirming(
      true,
      { follows: notFound },
      { follows: notFollowing },
    )(followsCheck);
    expect(verdict).toMatchObject({ outcome: 'not_following', source: 's1' });
    expect(verdict).not.toHaveProperty('confirmed');
  });

  it('lets a later source contradict not_found', async () => {
    const verdict = await confirming(
      true,
      { follows: notFound },
      { follows: verified },
    )(followsCheck);
    expect(verdict).toMatchObject({ outcome: 'verified', source: 's1' });
    expect(verdict).not.toHaveProperty('confirmed');
  });

  it('answers source_error when the confirming source fails', async () => {
    const verdict = await confirming(
      true,
      { follows: notFound },
      { follows: failed(timedOut) },
    )(followsCheck);
    expect(verdict.outcome).toBe('source_error');
  });

  it('confirms a liked not_found the same way', async () => {
    const verdict = await confirming(
      true,
      { liked: notFound },
      { liked: failed(timedOut) },
    )(likedCheck);
    expect(verdict.outcome).toBe('source_error');
  });

  it('keeps the first not_found when confirmation is off', async () => {
    const verdict = await confirming(
      false,
      { follows: notFound },
      { follows: verified },
    )(followsCheck);
    expect(verdict).toMatchObject({ outcome: 'not_found', source: 's0' });
  });

  it('lets a single source answer not_found', async () => {
    await expect(confirming(true, { follows: notFound })(followsCheck)).resolves.toMatchObject({
      outcome: 'not_found',
    });
  });
});

describe('liked lists', () => {
  const likedNotFollowing = (listExhausted: boolean): Answer<'liked'> => ({
    outcome: 'not_following',
    evidence: { ...listEvidence, listExhausted },
    cost,
  });

  it('never answers not liked from a list that was not read to its end', async () => {
    const { verify } = chain({ liked: likedNotFollowing(false) });
    const verdict = await verify(likedCheck);
    expect(verdict.outcome).toBe('source_error');
    expect(verdict.attempts[0]?.error?.kind).toBe('incomplete_list');
  });

  it('answers not liked from a list read to its end', async () => {
    const { verify } = chain({ liked: likedNotFollowing(true) });
    await expect(verify(likedCheck)).resolves.toMatchObject({ outcome: 'not_following' });
  });

  it('answers private for a hidden liked list without calling the next source', async () => {
    const { verify, fakes } = chain({ liked: { outcome: 'private', cost } }, { liked: verified });
    await expect(verify(likedCheck)).resolves.toMatchObject({ outcome: 'private' });
    expect(fakes[1]?.calls).toEqual([]);
  });
});

describe('verifyPerformer', () => {
  it('asks each source once per list kind for every follow target and liked video', async () => {
    const fakes = [fakeSource('s0', { follows: verified, liked: verified })];
    const verifyPerformer = verifyPerformerWith({
      sources: everyKind(fakes),
      clock: manualClock(),
      measurements: recordingSink(),
      pageCap: 3,
      confirmNotFollowing: false,
    });
    const { follows, liked } = await verifyPerformer({
      performer: followsCheck.performer,
      follows: [
        { target: followsCheck.target, targetId: followsCheck.targetId },
        { target: followsCheck.target, targetId: followsCheck.targetId },
      ],
      liked: [likedCheck.content, likedCheck.content, likedCheck.content],
    });
    expect(follows).toHaveLength(2);
    expect(liked).toHaveLength(3);
    expect(fakes[0]?.calls.filter((call) => call.kind === 'liked')).toHaveLength(3);
    expect(liked.every((verdict) => verdict.attempts.length === 1)).toBe(true);
  });
});
