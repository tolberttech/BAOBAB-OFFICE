import { defineConfig } from '@playwright/test';

const port = Number(process.env.E2E_PORT) || 4199;
export default defineConfig({
  testDir: 'e2e', fullyParallel: true, workers: 4, timeout: 45_000, expect: { timeout: 10_000 }, reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure', viewport: { width: 1280, height: 800 }, acceptDownloads: true, actionTimeout: 10_000 },
  // A new database every time, so that tests never depend on earlier runs.
  webServer: { command: 'node --disable-warning=ExperimentalWarning e2e/server.ts', url: `http://localhost:${port}/api/health`, reuseExistingServer: false, env: { PORT: String(port), LOG_LEVEL: 'silent' } },
});
