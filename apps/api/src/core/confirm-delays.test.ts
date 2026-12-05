import { describe, expect, it } from 'vitest';
import { confirmationDelayMs } from '@engagement-exchange/verification';
import { worldEnv } from '../testing/world.ts';
import { confirmDelaysOf } from './compose.ts';

describe('confirmDelaysOf', () => {
  it('gives Telegram its own confirmation delay and leaves TikTok and Instagram on the general one', () => {
    const env = worldEnv(
      { databaseUrl: 'postgres://localhost/unused', webOrigin: 'http://localhost:3000' },
      { VERIFICATION_CONFIRM_DELAY_SECONDS: '3', TELEGRAM_CONFIRM_DELAY_SECONDS: '45' },
    );
    const { confirmDelayMs, confirmDelayByPlatform } = confirmDelaysOf(env);

    expect(confirmationDelayMs('telegram', confirmDelayMs, confirmDelayByPlatform)).toBe(45_000);
    expect(confirmationDelayMs('instagram', confirmDelayMs, confirmDelayByPlatform)).toBe(3_000);
    expect(confirmationDelayMs('tiktok', confirmDelayMs, confirmDelayByPlatform)).toBe(3_000);
  });
});
