import {
  followingVisible,
  minFollowers,
  minPosts,
  publicAccount,
  recentActivity,
  type EligibilityRule,
} from './eligibility.ts';

export const instagramEligibilityRules: readonly EligibilityRule[] = [
  publicAccount,
  minFollowers,
  minPosts,
  recentActivity,
];

export const youtubeEligibilityRules: readonly EligibilityRule[] = [followingVisible];
