import { failed, type Answer } from './answer.ts';
import type { FollowsBatch } from './follows-batch.ts';

export const rejectUnfinishedList = (answer: Answer<'liked'>): Answer<'liked'> =>
  answer.outcome === 'not_following' && !answer.evidence.listExhausted
    ? failed(
        {
          kind: 'incomplete_list',
          message: `read ${String(answer.evidence.entriesRead)} liked entries without reaching the end of the list`,
        },
        answer.cost,
      )
    : answer;

export const rejectShortList = (
  { performerFollowingCount }: Pick<FollowsBatch, 'performerFollowingCount'>,
  answer: Answer<'follows'>,
): Answer<'follows'> => {
  if (performerFollowingCount === undefined || answer.outcome !== 'not_following') return answer;
  const { entriesRead } = answer.evidence;
  return entriesRead < performerFollowingCount
    ? failed(
        {
          kind: 'incomplete_list',
          message: `read ${String(entriesRead)} of ${String(performerFollowingCount)} following entries`,
        },
        answer.cost,
      )
    : answer;
};
