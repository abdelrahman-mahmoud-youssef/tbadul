import {
  accountId,
  parseContentId,
  parseHandle,
  type CheckOf,
  type Verdict,
} from '@engagement-exchange/verification';
import type { Performer, TaskTarget } from '../../domain/tasks/reservation.ts';
import type { TaskCheckRecord } from '../../ports/tasks/task-repository.ts';

export type TaskCheck = CheckOf<'follows'> | CheckOf<'liked'>;

const optional = (value: string | null): string | undefined => value ?? undefined;

export const taskCheckOf = (target: TaskTarget, performer: Performer): TaskCheck | undefined => {
  const performerHandle = parseHandle(performer.platform, performer.handle ?? '');
  if (!performerHandle.ok) return undefined;
  const performerId = accountId(
    performer.platform,
    performer.externalId,
    optional(performer.numericId),
  );
  if (target.kind === 'follow') {
    if (target.account === null) return undefined;
    const targetHandle = parseHandle(target.platform, target.account.handle ?? '');
    if (!targetHandle.ok) return undefined;
    return {
      kind: 'follows',
      performer: performerHandle.value,
      performerId,
      ...(performer.followingCount !== null && {
        performerFollowingCount: performer.followingCount,
      }),
      target: targetHandle.value,
      targetId: accountId(
        target.platform,
        target.account.externalId,
        optional(target.account.numericId),
      ),
    };
  }
  const content = parseContentId(target.platform, target.contentId ?? '');
  if (!content.ok) return undefined;
  return {
    kind: 'liked',
    performer: performerHandle.value,
    performerId,
    content: content.value,
  };
};

type Answered = Exclude<Verdict<'follows' | 'liked'>, { outcome: 'source_error' }>;

export const checkRecordOf = (
  reservationId: string,
  purpose: TaskCheckRecord['purpose'],
  verdict: Answered,
  checkedAt: number,
): TaskCheckRecord => ({
  reservationId,
  purpose,
  kind: verdict.check.kind,
  outcome: verdict.outcome,
  source: verdict.source,
  listExhausted: 'evidence' in verdict ? verdict.evidence.listExhausted : null,
  pagesRead: 'evidence' in verdict ? verdict.evidence.pagesRead : null,
  checkedAt,
});
