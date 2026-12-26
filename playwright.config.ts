import { defineConfig } from '@playwright/test';

const port = 3100;

export default defineConfig({
  testDir: 'test/browser',
  workers: 1,
  // The installed Google Chrome. Playwright does not download a browser.
  use: { baseURL: `http://localhost:${port}`, channel: 'chrome' },
  webServer: {
    command: 'node test/browser/server.ts',
    url: `http://localhost:${port}`,
    env: { PORT: String(port) },
    reuseExistingServer: false,
  },
});
