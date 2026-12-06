import { defineConfig, devices } from '@playwright/test';

process.env['E2E_PORT_BASE'] = '200';
process.env['E2E_OVERRIDES'] = JSON.stringify({
  INSTAGRAM_ENABLED: 'true',
  HIKERAPI_ACCESS_KEY: 'e2e-placeholder',
  TELEGRAM_ENABLED: 'true',
  TELEGRAM_BOT_TOKEN: 'e2e-placeholder',
  TELEGRAM_BOT_USERNAME: 'exchange_e2e_bot',
  YOUTUBE_ENABLED: 'true',
  YOUTUBE_API_KEY: 'e2e-placeholder',
});

export default defineConfig({
  testDir: './e2e/platforms',
  globalSetup: './e2e/global-setup.ts',
  reporter: [['list']],
  workers: 1,
  timeout: 60_000,
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://localhost:3200',
    locale: 'ar',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'instagram', testMatch: /instagram\.spec\.ts/ },
    { name: 'telegram', testMatch: /telegram\.spec\.ts/ },
    { name: 'youtube', testMatch: /youtube\.spec\.ts/ },
  ],
});
