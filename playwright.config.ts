import { defineConfig, devices } from '@playwright/test';
import { testDatabaseUrl } from './tests/database.ts';

const PORT = 3100;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] }, testIgnore: /phone/ },
    { name: 'phone', use: { ...devices['Pixel 7'] }, testMatch: /phone/ },
  ],
  webServer: {
    // The built app, as `npm start` runs it, on an empty database.
    command: 'node tests/e2e/prepare.ts && node dist/server/main.js',
    url: `http://localhost:${PORT}`,
    env: { DATABASE_URL: testDatabaseUrl('e2e'), PORT: String(PORT) },
    reuseExistingServer: false,
  },
});
