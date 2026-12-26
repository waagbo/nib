import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    globalSetup: "tests/database.ts",
    // The test files share one database.
    fileParallelism: false,
  },
});
