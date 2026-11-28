import type { Answer } from '../domain/answer.ts';
import type { CheckKind, CheckOf } from '../domain/check.ts';
import type { FollowsAnswer, FollowsBatch } from '../domain/follows-batch.ts';
import type { LikedAnswer, LikedBatch } from '../domain/liked-batch.ts';
import type { Platform } from '../domain/platform.ts';
import type { SourceName } from '../domain/source-name.ts';

export const priorities = ['interactive', 'background'] as const;

export type Priority = (typeof priorities)[number];

export interface CallContext {
  readonly signal: AbortSignal;
  readonly pageCap: number;
  readonly priority?: Priority;
}

export type FollowsAsk = { readonly kind: 'follows' } & FollowsBatch;

export type LikedAsk = { readonly kind: 'liked' } & LikedBatch;

export type SourceCheck = CheckOf<'profile'> | FollowsAsk | LikedAsk;

export type SourceCheckOf<K extends CheckKind> = Extract<SourceCheck, { readonly kind: K }>;

interface SourceAnswers {
  readonly profile: Answer<'profile'>;
  readonly follows: FollowsAnswer;
  readonly liked: LikedAnswer;
}

export type SourceAnswer<K extends CheckKind> = SourceAnswers[K];

export interface VerificationSource {
  readonly name: SourceName;
  readonly platform: Platform;
  readonly supports: ReadonlySet<CheckKind>;
  answer<K extends CheckKind>(
    check: SourceCheckOf<K>,
    context: CallContext,
  ): Promise<SourceAnswer<K>>;
}
