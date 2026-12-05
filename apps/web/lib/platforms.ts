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

export const kindLabelOf = (kind: TargetKind, platform: Platform): TargetKind | 'join' =>
  kind === 'follow' && platform === 'telegram' ? 'join' : kind;

export const platformFrom = (
  value: string | string[] | undefined,
  live: readonly Platform[],
): Platform => {
  const parsed = platform.safeParse(value);
  return parsed.success && live.includes(parsed.data) ? parsed.data : 'tiktok';
};
