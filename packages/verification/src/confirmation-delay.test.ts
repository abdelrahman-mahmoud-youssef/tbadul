import { describe, expect, it } from 'vitest';
import { confirmationDelayMs } from './create-verifier.ts';

describe('confirmationDelayMs', () => {
  it('uses a platform delay where one is set and the general delay elsewhere', () => {
    const byPlatform = { telegram: 30_000 };

    expect(confirmationDelayMs('telegram', 3_000, byPlatform)).toBe(30_000);
    expect(confirmationDelayMs('instagram', 3_000, byPlatform)).toBe(3_000);
    expect(confirmationDelayMs('tiktok', 3_000, byPlatform)).toBe(3_000);
  });
});
