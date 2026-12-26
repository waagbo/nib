import { defineConfig, devices } from '@playwright/test';
import { testDatabaseUrl } from './tests/database.js';

const PORT = 3187;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 40_000,
  fullyParallel: true,
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm start',
    // As behind a proxy, so that each test can say which address it comes from.
    env: { DATABASE_URL: testDatabaseUrl, PORT: String(PORT), TRUST_PROXY: '1' },
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: false,
  },
});
