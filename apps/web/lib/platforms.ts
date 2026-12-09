import {
  platform,
  type Features,
  type Platform,
  type TargetKind,
} from '@engagement-exchange/contracts';

const allUpcoming = ['instagram', 'telegram', 'youtube', 'x'] as const;

export type UpcomingPlatform = (typeof allUpcoming)[number];

export type PlatformId = Platform | UpcomingPlatform;

export const livePlatformsFor = (features: Features | undefined): readonly Platform[] =>
  platform.options.filter((id) => id === 'tiktok' || features?.[id] === true);

export const upcomingPlatformsFor = (live: readonly Platform[]): readonly UpcomingPlatform[] =>
  allUpcoming.filter((id) => !live.some((known) => known === id));

const followLabels: Partial<Record<Platform, 'join' | 'subscribe'>> = {
  telegram: 'join',
  youtube: 'subscribe',
};

export const kindLabelOf = (
  kind: TargetKind,
  platform: Platform,
): TargetKind | 'join' | 'subscribe' =>
  kind === 'follow' ? (followLabels[platform] ?? kind) : kind;

const youtubeChannelId = /^UC[A-Za-z0-9_-]{22}$/;

const profileBases: Record<Platform, (handle: string) => string> = {
  tiktok: (handle) => `https://www.tiktok.com/@${handle}`,
  instagram: (handle) => `https://www.instagram.com/${handle}`,
  telegram: (handle) => `https://t.me/${handle}`,
  youtube: (handle) =>
    youtubeChannelId.test(handle)
      ? `https://www.youtube.com/channel/${handle}`
      : `https://www.youtube.com/@${handle}`,
};

export const profileUrlOf = (platform: Platform, handle: string): string =>
  profileBases[platform](encodeURIComponent(handle));

export const platformFrom = (
  value: string | string[] | undefined,
  live: readonly Platform[],
): Platform => {
  const parsed = platform.safeParse(value);
  return parsed.success && live.includes(parsed.data) ? parsed.data : 'tiktok';
};

export const campaignKindsOf = (platform: Platform): readonly TargetKind[] =>
  platform === 'tiktok' ? ['follow', 'like'] : ['follow'];
