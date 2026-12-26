import { cpSync } from 'node:fs';

cpSync('src/server/migrations', 'dist/server/migrations', { recursive: true });
