import { accountId, matchAccount, type AccountId } from '../../domain/account-id.ts';
import { failed, type Answer } from '../../domain/answer.ts';
import type { FollowsRead, FollowsTarget } from '../../domain/follows-batch.ts';
import type { Handle } from '../../domain/handle.ts';
import type { SourceError } from '../../domain/outcome.ts';
import { err, ok } from '../../domain/result.ts';
import type { CallContext, VerificationSource } from '../../ports/verification-source.ts';
import { defineSource } from '../define-source.ts';
import { hikerapiClient, type HikerapiClient, type HikerapiDeps } from './hikerapi-client.ts';
import { perRequest, requests, scanFollowing, withPerformer } from '../list-scan.ts';
import {
  mediaPageSchema,
  usersPageSchema,
  userSchema,
  type ListedUser,
} from './hikerapi-schemas.ts';

const hiddenOrEmpty: SourceError = {
  kind: 'unsupported',
  message: 'hikerapi gave an empty following list, which cannot be told from a hidden one',
};

const listedOf = (user: ListedUser) => (user.pk === undefined ? {} : { numericId: user.pk });

export const hikerapiSource = ({ http, accessKey }: HikerapiDeps): VerificationSource => {
  const client = hikerapiClient({ http, accessKey });
  const get: HikerapiClient['get'] = (path, query, schema, signal, notFound) =>
    client.get(path, query, schema, signal, notFound);

  const latestPostOf = async (pk: string, signal: AbortSignal): Promise<number | undefined> => {
    const page = await get('/g2/user/medias', { user_id: pk }, mediaPageSchema, signal, 'error');
    if ('outcome' in page || !page.ok) return undefined;
    const times = page.value.response.items.flatMap((item) =>
      item.taken_at === undefined ? [] : [item.taken_at * 1000],
    );
    return times.length === 0 ? undefined : Math.max(...times);
  };

  const readProfile = async (
    handle: Handle,
    signal: AbortSignal,
    latestPost: boolean,
  ): Promise<Answer<'profile'>> => {
    const read = await get(
      '/v1/user/by/username',
      { username: handle.value },
      userSchema,
      signal,
      'answer',
    );
    if ('outcome' in read) return { outcome: 'not_found', cost: requests(1) };
    if (!read.ok) return failed(read.error, requests(1));
    const user = read.value;
    if (user.pk === undefined) {
      return failed({ kind: 'parse', message: 'hikerapi pk is not a safe integer' }, requests(1));
    }
    const readsPosts = latestPost && !user.is_private;
    const latestPostAt = readsPosts ? await latestPostOf(user.pk, signal) : undefined;
    return {
      outcome: 'verified',
      evidence: {
        accountId: accountId(handle.platform, user.pk, user.pk),
        bio: user.biography ?? '',
        isPrivate: user.is_private,
        ...(user.follower_count !== undefined && { followerCount: user.follower_count }),
        ...(user.following_count !== undefined && { followingCount: user.following_count }),
        ...(user.media_count !== undefined && { videoCount: user.media_count }),
        ...(latestPostAt !== undefined && { latestPostAt }),
      },
      cost: requests(readsPosts ? 2 : 1),
    };
  };

  const searched = async (
    performer: string,
    target: FollowsTarget,
    signal: AbortSignal,
  ): Promise<boolean> => {
    const page = await get(
      '/g2/user/following/search',
      { user_id: performer, query: target.target.value },
      usersPageSchema,
      signal,
      'error',
    );
    if ('outcome' in page || !page.ok) return false;
    return page.value.response.users.some(
      (user) => matchAccount(target.targetId, listedOf(user)) === 'same',
    );
  };

  const readFollows = async (
    performerId: AccountId,
    targets: readonly FollowsTarget[],
    context: CallContext,
    costBefore: number,
  ): Promise<FollowsRead> => {
    const performer = performerId.numericId ?? performerId.value;
    const found: boolean[] = [];
    for (const target of targets) found.push(await searched(performer, target, context.signal));
    const searches = costBefore + targets.length;
    const rest = targets.filter((_, index) => found[index] !== true);
    const scan =
      rest.length === 0
        ? { answers: [], listed: [] }
        : await scanFollowing(
            context,
            async (cursor: string | undefined) => {
              const page = await get(
                '/g2/user/following',
                { user_id: performer, ...(cursor !== undefined && { page_id: cursor }) },
                usersPageSchema,
                context.signal,
                'error',
              );
              if ('outcome' in page || !page.ok)
                return 'outcome' in page ? err(hiddenOrEmpty) : page;
              const next = page.value.next_page_id ?? undefined;
              return ok({
                items: page.value.response.users,
                ...(next !== undefined && { next }),
              });
            },
            rest,
            listedOf,
            perRequest(searches),
          );
    const emptyList = rest.length > 0 && scan.listed.length === 0;
    let restIndex = 0;
    const answers = targets.map((_, index): Answer<'follows'> => {
      if (found[index] === true) {
        return {
          outcome: 'verified',
          evidence: { pagesRead: 1, listExhausted: false, entriesRead: 1 },
          cost: requests(searches),
        };
      }
      const answer = scan.answers[restIndex];
      restIndex += 1;
      if (answer === undefined) return failed(hiddenOrEmpty);
      return emptyList && answer.outcome === 'not_following'
        ? failed(hiddenOrEmpty, answer.cost)
        : answer;
    });
    return { answers, listed: scan.listed };
  };

  return defineSource(
    { name: 'hiker', platform: 'instagram' },
    {
      profile: (check, context) =>
        readProfile(check.subject, context.signal, check.latestPost === true),
      follows: (check, context) =>
        withPerformer(
          check,
          (performer) => readProfile(performer, context.signal, false),
          (evidence) => !evidence.isPrivate,
          (performer, costBefore) => readFollows(performer, check.targets, context, costBefore),
        ),
    },
  );
};
