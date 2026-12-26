import { defineConfig, devices } from "@playwright/test";
import { adminUrl } from "./test/support/database-url.mjs";

const port = 3100;
const database = new URL(adminUrl);
database.pathname = "/taskboard_browser";

export default defineConfig({
  testDir: "test/browser",
  fullyParallel: true,
  use: { baseURL: `http://127.0.0.1:${port}` },
  projects: [
    { name: "desktop", use: devices["Desktop Chrome"] },
    { name: "phone", use: devices["Pixel 7"] },
  ],
  // Runs what `npm run build` made, as `npm start` does, on an emptied database.
  webServer: {
    command: "node test/support/reset-database.mjs && npm start",
    url: `http://127.0.0.1:${port}`,
    env: { DATABASE_URL: database.toString(), PORT: String(port) },
    reuseExistingServer: false,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
  },
});
