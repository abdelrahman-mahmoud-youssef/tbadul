import type { AccountId } from './account-id.ts';
import type { ContentId } from './content-id.ts';
import type { FollowsTarget } from './follows-batch.ts';
import type { Handle } from './handle.ts';
import type { Verdict } from './verdict.ts';

export interface PerformerRecheck {
  readonly performer: Handle;
  readonly performerId?: AccountId;
  readonly performerFollowingCount?: number;
  readonly follows: readonly FollowsTarget[];
  readonly liked: readonly ContentId[];
}

export interface PerformerVerdicts {
  readonly follows: readonly Verdict<'follows'>[];
  readonly liked: readonly Verdict<'liked'>[];
}
