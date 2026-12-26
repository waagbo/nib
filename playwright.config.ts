import { defineConfig, devices } from '@playwright/test';

const port = process.env.E2E_PORT ?? '3100';

export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  workers: 2,
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    // A phone's size, with touch. Chromium only, so it is no stand-in for a real phone.
    { name: 'phone', use: { ...devices['Pixel 7'] }, testIgnore: 'start.spec.ts' },
  ],
});
