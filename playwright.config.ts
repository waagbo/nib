import { defineConfig, devices } from "@playwright/test";

const port = 3100;

export default defineConfig({
  testDir: "test/e2e",
  forbidOnly: !!process.env.CI,
  use: { baseURL: `http://localhost:${port}`, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testIgnore: /phone/ },
    { name: "phone", use: { ...devices["Pixel 7"] }, testMatch: /phone/ },
  ],
  webServer: {
    command: "npm start",
    url: `http://localhost:${port}`,
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://postgres@127.0.0.1:5432/taskboard_test",
      PORT: String(port),
      // Lets each test come from an address of its own, so that they do not use up each other's sign-ups.
      TRUST_PROXY: "1",
    },
  },
});
