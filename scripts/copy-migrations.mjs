import { cpSync, rmSync } from 'node:fs';

const target = 'dist/server/server/migrations';
rmSync(target, { recursive: true, force: true });
cpSync('src/server/migrations', target, { recursive: true });
