import type { Currency, Ledger, Posting } from '@engagement-exchange/ledger';
import {
  accountId,
  followsReadList,
  parseHandle,
  type CheckOf,
  type Clock,
  type Verdict as SourceVerdict,
} from '@engagement-exchange/verification';
import { decideAfterCheck, type DecisionPolicy, type Verdict } from '../../domain/holds/decide.ts';
import { resolve, type Hold } from '../../domain/holds/hold.ts';
import type { Random } from '../../domain/holds/plan.ts';
import {
  decideSpot,
  outcomeOf,
  spotAfterRelease,
  type SpotPolicy,
} from '../../domain/holds/spot.ts';
import type { Performer } from '../../domain/tasks/reservation.ts';
import { earningsOf, pendingEarningsOf } from '../../domain/wallet/wallets.ts';
import type { HoldReader, SpotHold, VersionedHold } from '../../ports/holds/hold-repository.ts';
import type { TaskCheckRecord, TaskReader, TaskScope } from '../../ports/tasks/task-repository.ts';
import type { StrikeRecord } from '../../ports/trust/trust-store.ts';
import type { UnitOfWork } from '../../ports/unit-of-work.ts';
import type { ExchangeVerifier } from '../../ports/verifier.ts';
import { taskCheckOf, type TaskCheck } from '../tasks/task-check.ts';

export interface RecheckPolicy {
  readonly decision: DecisionPolicy;
  readonly spot: SpotPolicy;
  readonly batchWindowMs: number;
  readonly maxPages: number;
}

export interface RecheckDeps {
  readonly holds: HoldReader;
  readonly tasks: TaskReader;
  readonly unitOfWork: UnitOfWork<TaskScope>;
  readonly verifier: ExchangeVerifier;
  readonly clock: Clock;
  readonly random: Random;
  readonly policy: RecheckPolicy;
  readonly recordStrike: (strike: Omit<StrikeRecord, 'at'>) => Promise<unknown>;
  readonly settleCampaign: (campaignId: string) => Promise<unknown>;
}

export interface RecheckSummary {
  readonly released: number;
  readonly reversed: number;
  readonly waiting: number;
  readonly spotChecked: number;
}

type Evidence = Pick<TaskCheckRecord, 'kind' | 'source' | 'listExhausted' | 'pagesRead'>;

interface Reading {
  readonly verdict: Verdict;
  readonly evidence?: Evidence;
}

interface Item {
  readonly reading: Reading;
  readonly currency: Currency;
}

const unanswered: Reading = { verdict: { kind: 'source_error' } };

const readingOf = (verdict: SourceVerdict<'follows' | 'liked'>): Reading => {
  if (verdict.outcome === 'source_error') return unanswered;
  const list = 'evidence' in verdict ? verdict.evidence : undefined;
  const evidence: Evidence = {
    kind: verdict.check.kind,
    source: verdict.source,
    listExhausted: list?.listExhausted ?? null,
    pagesRead: list?.pagesRead ?? null,
  };
  const confirmed = verdict.confirmed ?? false;
  switch (verdict.outcome) {
    case 'verified':
    case 'private':
      return { verdict: { kind: verdict.outcome }, evidence };
    case 'not_following':
      return {
        verdict: { kind: 'not_following', listExhausted: list?.listExhausted ?? false, confirmed },
        evidence,
      };
    case 'not_found':
      return { verdict: { kind: 'not_found', confirmed }, evidence };
  }
};

type FollowGate =
  | { readonly count: number | undefined; readonly depthKnown: boolean }
  | { readonly reading: Reading };

const withoutDepth = (reading: Reading): Reading =>
  reading.verdict.kind === 'not_following'
    ? { ...reading, verdict: { ...reading.verdict, listExhausted: false } }
    : reading;

const followGate = async (deps: RecheckDeps, performer: Performer): Promise<FollowGate> => {
  if (!followsReadList(performer.platform)) return { count: undefined, depthKnown: true };
  const subject = parseHandle(performer.platform, performer.handle ?? '');
  if (!subject.ok) return { reading: unanswered };
  const profile = await deps.verifier.verify(
    {
      kind: 'profile',
      subject: subject.value,
      subjectId: accountId(
        performer.platform,
        performer.externalId,
        performer.numericId ?? undefined,
      ),
    },
    { priority: 'background' },
  );
  const evidence: Evidence = {
    kind: 'follows',
    source: 'source' in profile ? profile.source : null,
    listExhausted: null,
    pagesRead: null,
  };
  switch (profile.outcome) {
    case 'verified':
      return {
        count: profile.evidence.followingCount,
        depthKnown: profile.evidence.followingCount !== undefined,
      };
    case 'private':
      return { reading: { verdict: { kind: 'private' }, evidence } };
    case 'not_found':
      return {
        reading: {
          verdict: { kind: 'not_found', confirmed: profile.confirmed ?? false },
          evidence,
        },
      };
    default:
      return { reading: unanswered };
  }
};

const isFollows = (check: TaskCheck | undefined): check is CheckOf<'follows'> =>
  check?.kind === 'follows';

const isLiked = (check: TaskCheck | undefined): check is CheckOf<'liked'> =>
  check?.kind === 'liked';

const readAll = async (deps: RecheckDeps, holds: readonly Hold[]): Promise<readonly Item[]> => {
  const views = await Promise.all(
    holds.map(async (hold) => {
      const view = await deps.tasks.reservation(hold.reservationId);
      if (view === undefined) throw new Error(`hold ${hold.id} has no reservation`);
      return view;
    }),
  );
  const [first] = views;
  const performer =
    first === undefined
      ? undefined
      : await deps.tasks.performer(first.userId, { linkedAccountId: first.linkedAccountId });
  const entries = views.map((view) => ({
    currency: view.target.currency,
    check: performer === undefined ? undefined : taskCheckOf(view.target, performer),
  }));
  const checks = entries.map(({ check }) => check);
  const gate =
    performer !== undefined && checks.some(isFollows)
      ? await followGate(deps, performer)
      : undefined;
  const counted = gate !== undefined && 'count' in gate ? gate : undefined;
  const follows = counted === undefined ? [] : checks.filter(isFollows);
  const liked = checks.filter(isLiked);
  const subject = follows[0] ?? liked[0];
  const verdicts =
    subject === undefined
      ? { follows: [], liked: [] }
      : await deps.verifier.verifyPerformer(
          {
            performer: subject.performer,
            ...(subject.performerId !== undefined && { performerId: subject.performerId }),
            ...(counted?.count !== undefined && { performerFollowingCount: counted.count }),
            follows: follows.map(({ target, targetId }) => ({ target, targetId })),
            liked: liked.map(({ content }) => content),
          },
          { priority: 'background', pageCap: deps.policy.maxPages },
        );
  let nextFollow = 0;
  let nextLiked = 0;
  const answer = (verdict: SourceVerdict<'follows' | 'liked'> | undefined): Reading =>
    verdict === undefined ? unanswered : readingOf(verdict);
  return entries.map(({ currency, check }) => {
    if (check === undefined) return { reading: unanswered, currency };
    if (check.kind === 'liked') return { reading: answer(verdicts.liked[nextLiked++]), currency };
    if (counted === undefined) {
      return {
        reading: gate !== undefined && 'reading' in gate ? gate.reading : unanswered,
        currency,
      };
    }
    const reading = answer(verdicts.follows[nextFollow++]);
    return { reading: counted.depthKnown ? reading : withoutDepth(reading), currency };
  });
};

const post = async (
  ledger: Ledger,
  hold: Hold,
  kind: 'release' | 'reverse',
  currency: Currency,
  postings: readonly Posting[],
): Promise<void> => {
  const moving = postings.filter((posting) => posting.minor !== 0n);
  if (moving.length === 0) return;
  const posted = await ledger.postEntry({
    idempotencyKey: `${kind}:${hold.id}`,
    kind,
    ref: { type: 'hold', id: hold.id },
    currency,
    postings: moving,
  });
  if (!posted.ok)
    throw new Error(`${kind} of hold ${hold.id} could not be posted: ${posted.error.kind}`);
};

type Applied = 'released' | 'reversed' | 'waiting' | 'skipped';

const record = (
  reading: Reading,
  hold: Hold,
  purpose: TaskCheckRecord['purpose'],
  now: number,
): TaskCheckRecord | undefined => {
  const outcome = outcomeOf(reading.verdict);
  return outcome === undefined || reading.evidence === undefined
    ? undefined
    : { ...reading.evidence, reservationId: hold.reservationId, purpose, outcome, checkedAt: now };
};

const applyDecision = (
  deps: RecheckDeps,
  { hold, version }: VersionedHold,
  { reading, currency }: Item,
  now: number,
): Promise<Applied> => {
  const decision = decideAfterCheck(
    hold,
    reading.verdict,
    Math.max(now, hold.nextCheckAt),
    deps.policy.decision,
  );
  return deps.unitOfWork.run(async ({ tasks, holds, ledger, notifier }) => {
    await tasks.lockCampaign(hold.campaignId);
    const locked = await holds.lock(hold.id);
    if (locked?.version !== version || locked.hold.state !== 'holding') return 'skipped';
    const check = record(reading, hold, now >= hold.endsAt ? 'gate' : 'recheck', now);
    if (check !== undefined) await tasks.recordCheck(check);
    if (decision.kind === 'continue') {
      await holds.save(decision.hold, version);
      return 'waiting';
    }
    const reservation = await tasks.lock(hold.reservationId);
    if (reservation === undefined) throw new Error(`hold ${hold.id} has no reservation`);
    const pending = pendingEarningsOf(hold.userId);
    const escrow = { kind: 'campaign_escrow', campaignId: hold.campaignId } as const;
    if (decision.kind === 'release') {
      await holds.save(resolve(hold, 'released', decision.reason, now), version);
      await tasks.settle(reservation, { state: 'released' });
      await post(ledger, hold, 'release', currency, [
        { account: pending, minor: -hold.rewardMinor },
        { account: earningsOf(hold.userId), minor: hold.rewardMinor },
        { account: escrow, minor: -hold.feeMinor },
        { account: { kind: 'platform_revenue' }, minor: hold.feeMinor },
      ]);
      await holds.scheduleSpot(
        hold.id,
        spotAfterRelease(decision.reason, now, deps.policy.spot, deps.random),
      );
      await notifier.notify({
        userId: hold.userId,
        kind: 'reward_released',
        key: `release:${hold.id}`,
        amountMinor: hold.rewardMinor,
        subjectId: hold.reservationId,
      });
      return 'released';
    }
    await holds.save(resolve(hold, 'reversed', decision.reason, now), version);
    await tasks.settle(reservation, { state: 'reversed', reason: decision.reason });
    await post(ledger, hold, 'reverse', currency, [
      { account: pending, minor: -hold.rewardMinor },
      { account: escrow, minor: hold.rewardMinor },
    ]);
    await notifier.notify({
      userId: hold.userId,
      kind: 'reward_reversed',
      key: `reverse:${hold.id}`,
      amountMinor: hold.rewardMinor,
      reason: decision.reason,
      subjectId: hold.reservationId,
    });
    return 'reversed';
  });
};

const applySpot = async (
  deps: RecheckDeps,
  { hold }: SpotHold,
  { reading }: Item,
  now: number,
): Promise<void> => {
  const decision = decideSpot(hold, reading.verdict, now, deps.policy.spot);
  const check = record(reading, hold, 'spot', now);
  const taskCheckId =
    check === undefined ? null : await deps.unitOfWork.run(({ tasks }) => tasks.recordCheck(check));
  if (decision.kind === 'done' && decision.violation !== undefined) {
    await deps.recordStrike({
      userId: hold.userId,
      reservationId: hold.reservationId,
      reason: decision.violation,
      taskCheckId,
    });
  }
  await deps.unitOfWork.run(({ holds }) =>
    holds.scheduleSpot(hold.id, decision.kind === 'retry' ? decision.at : null),
  );
};

export const recheckWith = (deps: RecheckDeps) => ({
  duePerformers: (limit: number) => deps.holds.duePerformers(deps.clock.now(), limit),

  recheckPerformer: async (performerPlatformAccountId: string): Promise<RecheckSummary> => {
    const now = deps.clock.now();
    const batch = await deps.holds.batchOf(
      performerPlatformAccountId,
      now,
      now + deps.policy.batchWindowMs,
    );
    const items = await readAll(deps, [
      ...batch.holding.map(({ hold }) => hold),
      ...batch.spot.map(({ hold }) => hold),
    ]);
    const counts = { released: 0, reversed: 0, waiting: 0, spotChecked: 0 };
    const touched = new Set<string>();
    for (const [index, versioned] of batch.holding.entries()) {
      const item = items[index];
      if (item === undefined) continue;
      const applied = await applyDecision(deps, versioned, item, now);
      if (applied === 'skipped') continue;
      counts[applied] += 1;
      if (applied !== 'waiting') touched.add(versioned.hold.campaignId);
    }
    for (const [index, spot] of batch.spot.entries()) {
      const item = items[batch.holding.length + index];
      if (item === undefined) continue;
      await applySpot(deps, spot, item, now);
      counts.spotChecked += 1;
    }
    for (const campaignId of touched) await deps.settleCampaign(campaignId);
    return counts;
  },
});
