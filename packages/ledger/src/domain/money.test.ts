import { describe, expect, it } from 'vitest';
import { money, parseMinor } from './money.ts';

describe('parseMinor', () => {
  it.each([
    ['0', 0n],
    ['150', 150n],
    ['999999999999999999', 999_999_999_999_999_999n],
  ])('reads %s as a whole number of minor units', (digits, expected) => {
    expect(parseMinor(digits)).toBe(expected);
  });

  it.each(['', '-1', '1.5', '1e3', ' 1', '1000000000000000000', 'abc'])('refuses %j', (digits) => {
    expect(parseMinor(digits)).toBeUndefined();
  });
});

describe('money', () => {
  it('holds minor units and a currency', () => {
    expect(money(250n, 'EGP')).toEqual({ minor: 250n, currency: 'EGP' });
  });
});
