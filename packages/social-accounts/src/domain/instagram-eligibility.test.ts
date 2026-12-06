import { describe, expect, it } from 'vitest';
import { evaluateEligibility, type EligibilityConfig } from './eligibility.ts';
import { instagramEligibilityRules, youtubeEligibilityRules } from './instagram-eligibility.ts';
import type { ProfileFacts } from './profile-facts.ts';

const day = 86_400_000;
const now = Date.UTC(2026, 11, 4);
const config: EligibilityConfig = {
  minFollowers: 50,
  minPosts: 3,
  activeWithinDays: 90,
  inconclusiveBlocks: false,
};

const good: ProfileFacts = {
  isPrivate: false,
  followerCount: 50,
  videoCount: 3,
  latestPostAt: now - 10 * day,
};

const rulesOf = (facts: ProfileFacts) =>
  evaluateEligibility(facts, now, config, instagramEligibilityRules).results.map(
    (result) => result.rule,
  );

describe('Instagram eligibility', () => {
  it('checks a public account, followers, posts and recent activity, and not following visibility', () => {
    expect(rulesOf(good)).toEqual([
      'public_account',
      'min_followers',
      'min_posts',
      'recent_activity',
    ]);
    expect(evaluateEligibility(good, now, config, instagramEligibilityRules).eligible).toBe(true);
  });

  it('refuses a private account, too few followers or posts, and an inactive one', () => {
    const refused = [
      { ...good, isPrivate: true },
      { ...good, followerCount: 49 },
      { ...good, videoCount: 2 },
      { ...good, latestPostAt: now - 91 * day },
    ].map((facts) => evaluateEligibility(facts, now, config, instagramEligibilityRules).eligible);

    expect(refused).toEqual([false, false, false, false]);
  });

  it('stays eligible when the latest post time is unknown and inconclusive results do not block', () => {
    const withoutActivity: ProfileFacts = {
      isPrivate: good.isPrivate,
      followerCount: 50,
      videoCount: 3,
    };

    const report = evaluateEligibility(withoutActivity, now, config, instagramEligibilityRules);

    expect(report.eligible).toBe(true);
    expect(report.results.at(-1)).toEqual({
      rule: 'recent_activity',
      result: 'inconclusive',
      reason: 'activity_unknown',
    });
  });
});

describe('YouTube eligibility', () => {
  const viewer: ProfileFacts = { isPrivate: false, followerCount: 0, videoCount: 0 };

  it('accepts a channel without videos or subscribers whose subscriptions are public', () => {
    const report = evaluateEligibility(
      { ...viewer, followingVisible: true },
      now,
      config,
      youtubeEligibilityRules,
    );

    expect(report).toMatchObject({
      eligible: true,
      results: [{ rule: 'following_visible', result: 'pass' }],
    });
  });

  it('refuses a channel whose subscriptions are private', () => {
    const report = evaluateEligibility(
      { ...viewer, followingVisible: false },
      now,
      config,
      youtubeEligibilityRules,
    );

    expect(report).toMatchObject({
      eligible: false,
      results: [{ rule: 'following_visible', result: 'fail', reason: 'following_hidden' }],
    });
  });
});
