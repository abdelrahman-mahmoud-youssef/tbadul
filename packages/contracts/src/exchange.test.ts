import { describe, expect, it } from 'vitest';
import {
  campaignRequest,
  minorAmount,
  moneyJson,
  resolutionReason,
  reversalReason,
} from './index.ts';

describe('money in JSON', () => {
  it.each(['0', '1500', '999999999999999999'])('accepts %s minor units', (amount) => {
    expect(minorAmount.safeParse(amount).success).toBe(true);
  });

  it.each(['', '-5', '1.5', '1e3', '1000000000000000000', 15])('refuses %j', (amount) => {
    expect(minorAmount.safeParse(amount).success).toBe(false);
  });

  it('carries the currency with the amount', () => {
    expect(moneyJson.parse({ amountMinor: '250', currency: 'EGP' })).toEqual({
      amountMinor: '250',
      currency: 'EGP',
    });
    expect(moneyJson.safeParse({ amountMinor: '250', currency: 'USD' }).success).toBe(false);
  });
});

describe('campaignRequest', () => {
  const base = { platform: 'tiktok', title: 'Launch', targets: [] as unknown[] };

  it('reads each target by its kind', () => {
    const parsed = campaignRequest.parse({
      ...base,
      targets: [
        { kind: 'follow', account: '@brand', slots: 10 },
        { kind: 'like', url: 'https://example.test/video/1', slots: 5, rewardMinor: '30' },
        {
          kind: 'comment',
          url: 'https://example.test/video/1',
          slots: 2,
          rules: { minLength: 10 },
        },
      ],
    });
    expect(parsed.targets.map((target) => target.kind)).toEqual(['follow', 'like', 'comment']);
  });

  it.each([
    ['no targets', []],
    ['a follow without an account', [{ kind: 'follow', slots: 1 }]],
    ['a like without a url', [{ kind: 'like', slots: 1 }]],
    ['zero slots', [{ kind: 'follow', account: 'a', slots: 0 }]],
    ['an unknown kind', [{ kind: 'share', url: 'x', slots: 1 }]],
    ['a fractional reward', [{ kind: 'follow', account: 'a', slots: 1, rewardMinor: '1.5' }]],
  ])('refuses %s', (_label, targets) => {
    expect(campaignRequest.safeParse({ ...base, targets }).success).toBe(false);
  });
});

describe('resolution reasons', () => {
  it('include every reversal reason', () => {
    expect(resolutionReason.options).toEqual(expect.arrayContaining([...reversalReason.options]));
  });
});
