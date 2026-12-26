import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "test/browser",
  // Uses the installed Google Chrome; set PLAYWRIGHT_CHANNEL=chromium for Playwright's own.
  use: { channel: process.env.PLAYWRIGHT_CHANNEL ?? "chrome" },
});
