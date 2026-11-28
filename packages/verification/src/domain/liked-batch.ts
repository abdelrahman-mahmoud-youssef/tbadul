import type { AccountId } from './account-id.ts';
import { failed, type Answer, type ListUnread } from './answer.ts';
import type { CheckOf } from './check.ts';
import type { ContentId } from './content-id.ts';
import type { Handle } from './handle.ts';

export interface LikedBatch {
  readonly performer: Handle;
  readonly performerId?: AccountId;
  readonly contents: readonly ContentId[];
}

export interface LikedRead {
  readonly answers: readonly Answer<'liked'>[];
}

export type LikedAnswer = ListUnread | LikedRead;

export const likedBatchOf = ({ content, ...performer }: CheckOf<'liked'>): LikedBatch => ({
  ...performer,
  contents: [content],
});

export const likedChecksOf = ({ contents, ...performer }: LikedBatch): CheckOf<'liked'>[] =>
  contents.map((content) => ({ ...performer, content, kind: 'liked' }));

export const likedAnswerAt = (answer: LikedAnswer, index: number): Answer<'liked'> =>
  'answers' in answer
    ? (answer.answers[index] ??
      failed({ kind: 'unexpected', message: 'the source gave no answer for a liked video' }))
    : answer;
