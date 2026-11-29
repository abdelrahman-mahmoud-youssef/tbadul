import { describe, expect, it } from 'vitest';
import { feeFor, formatMinor, minorFromPounds } from './money';

describe('money', () => {
  it('reads pounds and piastres into minor units', () => {
    expect(minorFromPounds('5')).toBe(500n);
    expect(minorFromPounds('5.5')).toBe(550n);
    expect(minorFromPounds('5,25')).toBe(525n);
    expect(minorFromPounds('5.255')).toBeUndefined();
    expect(minorFromPounds('-1')).toBeUndefined();
  });

  it('computes the fee as the API does, with its floor', () => {
    expect(feeFor(500n, 2000, 100n)).toBe(100n);
    expect(feeFor(1_001n, 2000, 100n)).toBe(201n);
    expect(feeFor(50n, 2000, 100n)).toBe(100n);
  });

  it('formats minor units as Egyptian pounds with Latin digits', () => {
    expect(formatMinor(60_000n)).toContain('600.00');
    expect(formatMinor(-500n)).toContain('5.00');
  });
});
