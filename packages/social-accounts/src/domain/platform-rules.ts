import type { Platform } from '@engagement-exchange/verification';
import {
  followingVisible,
  minFollowers,
  minPosts,
  publicAccount,
  recentActivity,
  ruleNames,
  type EligibilityConfig,
  type EligibilityRule,
  type RuleName,
} from './eligibility.ts';

const ruleOf: Readonly<Record<RuleName, EligibilityRule>> = {
  public_account: publicAccount,
  following_visible: followingVisible,
  min_followers: minFollowers,
  min_posts: minPosts,
  recent_activity: recentActivity,
};

const ruleNamesOf: Readonly<Record<Platform, readonly RuleName[]>> = {
  tiktok: ruleNames,
  telegram: ruleNames,
  instagram: ['public_account', 'min_followers', 'min_posts', 'recent_activity'],
  youtube: ['following_visible'],
};

export const rulesFor = (platform: Platform): readonly EligibilityRule[] =>
  ruleNamesOf[platform].map((name) => ruleOf[name]);

export interface RuleSummary {
  readonly rule: RuleName;
  readonly threshold?: number;
}

const thresholdOf = (rule: RuleName, config: EligibilityConfig): number | undefined => {
  switch (rule) {
    case 'min_followers':
      return config.minFollowers;
    case 'min_posts':
      return config.minPosts;
    case 'recent_activity':
      return config.activeWithinDays;
    case 'public_account':
    case 'following_visible':
      return undefined;
  }
};

export const ruleSummariesFor = (
  platform: Platform,
  config: EligibilityConfig,
): readonly RuleSummary[] =>
  ruleNamesOf[platform].map((rule) => {
    const threshold = thresholdOf(rule, config);
    return threshold === undefined ? { rule } : { rule, threshold };
  });
