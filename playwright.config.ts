import { defineConfig, devices } from '@playwright/test'

const port = 3100

export default defineConfig({
  testDir: 'tests/browser',
  globalTeardown: './tests/browser/teardown.ts',
  // Every test signs up its own User, so they can share one server.
  fullyParallel: true,
  use: { baseURL: `http://127.0.0.1:${port}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'node --import tsx tests/browser/serve.ts',
    url: `http://127.0.0.1:${port}`,
    env: { PORT: String(port) },
  },
})
