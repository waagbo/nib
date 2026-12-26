import { defineConfig, devices } from '@playwright/test'

const port = 3100

export default defineConfig({
  testDir: 'tests/browser',
  reporter: 'list',
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure', ...devices['Desktop Chrome'] },
  webServer: {
    command: 'node tests/browser/start-server.mjs',
    url: `http://localhost:${port}`,
    env: { PORT: String(port) },
  },
})
