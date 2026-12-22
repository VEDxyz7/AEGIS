import { defineConfig } from '@playwright/test';
export default defineConfig({ testDir: './tests', workers: 1, timeout: 150_000,
  use: { baseURL: 'http://127.0.0.1:3022', channel: 'chrome', viewport: { width: 1440, height: 1000 }, trace: 'off' },
  webServer: { command: 'node tests/start-local.mjs', url: 'http://127.0.0.1:3022', timeout: 90_000, reuseExistingServer: false,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 } },
});
