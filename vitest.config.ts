import { defineConfig } from 'vitest/config';

// Password hashing is slow on purpose, and tests of the limits do a lot of it.
export default defineConfig({ test: { include: ['tests/api/**/*.test.ts'], testTimeout: 30_000 } });
