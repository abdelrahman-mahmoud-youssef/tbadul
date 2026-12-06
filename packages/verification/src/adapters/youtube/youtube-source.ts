import { accountId } from '../../domain/account-id.ts';
import { failed, type Answer } from '../../domain/answer.ts';
import type { FollowsRead, FollowsTarget } from '../../domain/follows-batch.ts';
import type { Cost } from '../../domain/outcome.ts';
import { youtubeChannelId } from '../../domain/platforms/youtube.ts';
import type { VerificationSource } from '../../ports/verification-source.ts';
import { defineSource } from '../define-source.ts';
import { youtubeClient, type YoutubeDeps } from './youtube-client.ts';
import { channelsSchema, subscriptionsSchema, visibilitySchema } from './youtube-schemas.ts';

const units = (amount: number): Cost => ({ unit: 'units', amount });

const pageSize = 50;

const chunks = <T>(items: readonly T[]): T[][] =>
  Array.from({ length: Math.ceil(items.length / pageSize) }, (_, index) =>
    items.slice(index * pageSize, (index + 1) * pageSize),
  );

export const youtubeSource = (deps: YoutubeDeps): VerificationSource => {
  const client = youtubeClient(deps);

  const subscriptionsVisible = async (
    channel: string,
    signal: AbortSignal,
  ): Promise<boolean | undefined> => {
    const read = await client.list(
      'subscriptions',
      { part: 'id', channelId: channel, maxResults: '1' },
      visibilitySchema,
      signal,
    );
    if ('refused' in read) return read.refused === 'subscriptionForbidden' ? false : undefined;
    return read.ok ? true : undefined;
  };

  const answerChunk = async (
    performer: string,
    targets: readonly FollowsTarget[],
    signal: AbortSignal,
  ): Promise<Answer<'follows'>[]> => {
    const read = await client.list(
      'subscriptions',
      {
        part: 'snippet',
        channelId: performer,
        forChannelId: targets.map(({ targetId }) => targetId.value).join(','),
        maxResults: String(pageSize),
      },
      subscriptionsSchema,
      signal,
    );
    const cost = units(1);
    if ('refused' in read) {
      const outcome = read.refused === 'subscriptionForbidden' ? 'private' : 'not_found';
      return targets.map(() => ({ outcome, cost }));
    }
    if (!read.ok) return targets.map(() => failed(read.error, cost));
    const subscribed = new Set(read.value.items.map((item) => item.snippet.resourceId.channelId));
    return targets.map(({ targetId }) => ({
      outcome: subscribed.has(targetId.value) ? 'verified' : 'not_following',
      evidence: { pagesRead: 1, listExhausted: true, entriesRead: read.value.items.length },
      cost,
    }));
  };

  return defineSource(
    { name: 'youtube', platform: 'youtube' },
    {
      profile: async (check, context): Promise<Answer<'profile'>> => {
        const id = check.subjectId?.value ?? check.subject.value;
        const read = await client.list(
          'channels',
          {
            part: 'id,snippet,statistics',
            ...(youtubeChannelId.test(id) ? { id } : { forHandle: `@${id}` }),
          },
          channelsSchema,
          context.signal,
        );
        if ('refused' in read) return { outcome: 'not_found', cost: units(1) };
        if (!read.ok) return failed(read.error, units(1));
        const [channel] = read.value.items;
        if (channel === undefined) return { outcome: 'not_found', cost: units(1) };
        const followingVisible = await subscriptionsVisible(channel.id, context.signal);
        const statistics = channel.statistics;
        return {
          outcome: 'verified',
          evidence: {
            accountId: accountId('youtube', channel.id),
            bio: '',
            isPrivate: false,
            ...(followingVisible !== undefined && { followingVisible }),
            ...(statistics?.hiddenSubscriberCount !== true &&
              statistics?.subscriberCount !== undefined && {
                followerCount: statistics.subscriberCount,
              }),
            ...(statistics?.videoCount !== undefined && { videoCount: statistics.videoCount }),
          },
          cost: units(2),
        };
      },
      follows: async (check, context): Promise<FollowsRead> => {
        const performer = check.performerId?.value;
        if (performer === undefined) {
          const unsupported = failed({
            kind: 'unsupported',
            message: 'youtube reads subscriptions by channel id',
          });
          return { answers: check.targets.map(() => unsupported), listed: [] };
        }
        const answers: Answer<'follows'>[] = [];
        for (const chunk of chunks(check.targets)) {
          answers.push(...(await answerChunk(performer, chunk, context.signal)));
        }
        return { answers, listed: [] };
      },
    },
  );
};
