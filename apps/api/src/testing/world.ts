import { createHash, randomUUID } from 'node:crypto';
import { auth_users } from '@engagement-exchange/db';
import {
  accountId,
  type AccountId,
  type AssembledSources,
  type KnownSourceName,
} from '@engagement-exchange/verification';
import {
  fakeSource,
  followingPages,
  manualClock,
  type FakeAnswers,
  type FollowsHandler,
  type ManualClock,
} from '@engagement-exchange/verification/testing';
import { eq } from 'drizzle-orm';
import type { Api } from '../core/compose.ts';
import { envSchema, type Env } from '../core/config.ts';

const dayMs = 86_400_000;

export interface Profile {
  readonly isPrivate?: boolean | undefined;
  readonly missing?: boolean | undefined;
  readonly followerCount?: number | undefined;
}

export interface World {
  readonly clock: ManualClock;
  readonly profiles: Map<string, Profile>;
  readonly telegramUsers: Set<string>;
  readonly unmanagedChannels: Set<string>;
  readonly following: Map<string, Set<string>>;
  readonly followsEveryone: Set<string>;
  readonly failing: Set<string>;
  readonly entered: { count: number };
  gate?: Promise<void>;
}

export const uniqueHandle = (prefix: string): string => `${prefix}_${randomUUID().slice(0, 8)}`;

export const idOf = (handle: string): AccountId => accountId('tiktok', `id-${handle}`);

export const createWorld = (startsAt = Date.UTC(2026, 10, 7)): World => ({
  clock: manualClock(startsAt),
  profiles: new Map(),
  telegramUsers: new Set(),
  unmanagedChannels: new Set(),
  following: new Map(),
  followsEveryone: new Set(),
  failing: new Set(),
  entered: { count: 0 },
});

export const unfollow = (world: World, performer: string, target: string): void => {
  world.following.get(performer)?.delete(target);
};

export const follow = (world: World, performer: string, target: string): void => {
  const followed = world.following.get(performer) ?? new Set<string>();
  followed.add(target);
  world.following.set(performer, followed);
};

const followsIn =
  (world: World): FollowsHandler =>
  async (check, context) => {
    world.entered.count += 1;
    await world.gate;
    const performer = check.performer.value;
    if (world.failing.has(performer)) {
      return { outcome: 'source_error', error: { kind: 'network', message: 'unreachable' } };
    }
    const listed = world.followsEveryone.has(performer)
      ? check.targets.map(({ targetId }) => targetId.value)
      : [...(world.following.get(performer) ?? [])].map((handle) => idOf(handle).value);
    return followingPages(listed.map((value) => ({ value })))(check, context);
  };

const profileIn =
  (
    world: World,
    unit: 'units' | 'request',
  ): Extract<FakeAnswers['profile'], (...args: never[]) => unknown> =>
  (check) => {
    const handle = check.subject.value;
    if (world.failing.has(handle)) {
      return Promise.resolve({
        outcome: 'source_error',
        error: { kind: 'network', message: 'unreachable' },
      });
    }
    const profile = world.profiles.get(handle) ?? {};
    if (profile.missing === true) {
      return Promise.resolve({ outcome: 'not_found', cost: { unit, amount: 1 } });
    }
    return Promise.resolve({
      outcome: 'verified',
      evidence: {
        accountId: accountId(check.subject.platform, idOf(handle).value),
        bio: '',
        isPrivate: profile.isPrivate ?? false,
        followingVisible: true,
        followerCount: profile.followerCount ?? 100,
        followingCount: world.following.get(handle)?.size ?? 0,
        videoCount: 10,
        latestPostAt: world.clock.now() - dayMs,
      },
      cost: { unit, amount: 1 },
    });
  };

const chatIdOf = (handle: string): string =>
  `-100${String(createHash('sha256').update(handle).digest().readUInt32BE(0))}`;

const unreachable = {
  outcome: 'source_error',
  error: { kind: 'network', message: 'unreachable' },
} as const;

const telegramProfile =
  (world: World): Extract<FakeAnswers['profile'], (...args: never[]) => unknown> =>
  (check) => {
    const channel = check.subject.value;
    if (world.failing.has(channel)) return Promise.resolve(unreachable);
    if (world.telegramUsers.has(channel) || world.profiles.get(channel)?.missing === true) {
      return Promise.resolve({ outcome: 'not_found', cost: { unit: 'request', amount: 1 } });
    }
    const id = chatIdOf(channel);
    return Promise.resolve({
      outcome: 'verified',
      evidence: {
        accountId: accountId('telegram', id, id),
        bio: '',
        isPrivate: false,
        managedByUs: !world.unmanagedChannels.has(channel),
      },
      cost: { unit: 'request', amount: 3 },
    });
  };

const telegramMembers =
  (world: World): FollowsHandler =>
  (check) => {
    const performer = check.performer.value;
    if (world.failing.has(performer)) return Promise.resolve(unreachable);
    if (check.performerId?.numericId === undefined) {
      return Promise.resolve({
        outcome: 'source_error',
        error: { kind: 'unsupported', message: 'telegram checks members by numeric id' },
      });
    }
    const joined = world.following.get(performer) ?? new Set<string>();
    return Promise.resolve({
      answers: check.targets.map(({ target, targetId }) =>
        targetId.numericId === undefined
          ? { outcome: 'source_error', error: { kind: 'unsupported', message: 'no chat id' } }
          : {
              outcome: joined.has(target.value) ? 'verified' : 'not_following',
              evidence: { pagesRead: 1, listExhausted: true, entriesRead: 1 },
              cost: { unit: 'request', amount: 1 },
            },
      ),
      listed: [],
    });
  };

const channelIdOf = (handle: string): string =>
  `UC${createHash('sha256').update(handle).digest('base64url').slice(0, 22)}`;

const youtubeChannel =
  (world: World): Extract<FakeAnswers['profile'], (...args: never[]) => unknown> =>
  (check) => {
    const channel = check.subject.value;
    if (world.failing.has(channel)) return Promise.resolve(unreachable);
    const profile = world.profiles.get(channel) ?? {};
    if (profile.missing === true) {
      return Promise.resolve({ outcome: 'not_found', cost: { unit: 'units', amount: 1 } });
    }
    return Promise.resolve({
      outcome: 'verified',
      evidence: {
        accountId: accountId('youtube', channelIdOf(channel)),
        bio: '',
        isPrivate: false,
        followingVisible: profile.isPrivate !== true,
        videoCount: 0,
      },
      cost: { unit: 'units', amount: 2 },
    });
  };

const youtubeSubscriptions =
  (world: World): FollowsHandler =>
  (check) => {
    const performer = check.performer.value;
    if (world.failing.has(performer)) return Promise.resolve(unreachable);
    if (check.performerId === undefined) {
      return Promise.resolve({
        outcome: 'source_error',
        error: { kind: 'unsupported', message: 'youtube reads subscriptions by channel id' },
      });
    }
    if (world.profiles.get(performer)?.isPrivate === true) {
      return Promise.resolve({ outcome: 'private', cost: { unit: 'units', amount: 1 } });
    }
    const subscribed = new Set(
      [...(world.following.get(performer) ?? [])].map((handle) => channelIdOf(handle)),
    );
    return Promise.resolve({
      answers: check.targets.map(({ targetId }) => ({
        outcome: subscribed.has(targetId.value) ? 'verified' : 'not_following',
        evidence: { pagesRead: 1, listExhausted: true, entriesRead: subscribed.size },
        cost: { unit: 'units', amount: 1 },
      })),
      listed: [],
    });
  };

export const sourcesOf = (world: World): AssembledSources => {
  const follows = followsIn(world);
  return new Map<KnownSourceName, ReturnType<typeof fakeSource>>([
    ['ensemble', fakeSource('ensemble', { profile: profileIn(world, 'units'), follows })],
    ['scraptik', fakeSource('scraptik', { follows })],
    ['hiker', fakeSource('hiker', { profile: profileIn(world, 'request'), follows }, 'instagram')],
    [
      'telegram',
      fakeSource(
        'telegram',
        { profile: telegramProfile(world), follows: telegramMembers(world) },
        'telegram',
      ),
    ],
    [
      'youtube',
      fakeSource(
        'youtube',
        { profile: youtubeChannel(world), follows: youtubeSubscriptions(world) },
        'youtube',
      ),
    ],
  ]);
};

export interface WorldEnvSettings {
  readonly databaseUrl: string;
  readonly webOrigin: string;
}

export const worldEnv = (settings: WorldEnvSettings, overrides: Record<string, string> = {}): Env =>
  envSchema.parse({
    DATABASE_URL: settings.databaseUrl,
    BETTER_AUTH_SECRET: 'test-secret-that-is-long-enough-for-better-auth',
    PUBLIC_WEB_ORIGIN: settings.webOrigin,
    CORS_ORIGINS: settings.webOrigin,
    LOG_LEVEL: 'silent',
    VERIFICATION_SOURCE_ORDER_PROFILE: 'ensemble',
    VERIFICATION_SOURCE_ORDER_FOLLOWS: 'ensemble,scraptik',
    VERIFICATION_SOURCE_ORDER_LIKED: 'ensemble',
    RATE_LIMIT_MAX: '1000',
    VERIFICATION_CONFIRM_DELAY_SECONDS: '0',
    TELEGRAM_CONFIRM_DELAY_SECONDS: '0',
    AUTH_ATTEMPTS_PER_MINUTE: '1000',
    ...overrides,
  });

export const promoteToAdmin = async (api: Api, email: string): Promise<void> => {
  await api.database.db
    .update(auth_users)
    .set({ role: 'admin' })
    .where(eq(auth_users.email, email));
};
