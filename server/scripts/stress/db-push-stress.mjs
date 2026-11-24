// Sync the throwaway `stress` Postgres schema to the current prisma/schema.prisma
// (same env isolation as run-tests-stress.mjs — never touches the prod schema).
//
//   node scripts/stress/db-push-stress.mjs

import { config } from 'dotenv';
import { spawnSync } from 'node:child_process';

config();

const fix = (v) => {
  if (!v) return v;
  if (/[?&]schema=/.test(v)) return v;
  return v + (v.includes('?') ? '&' : '?') + 'schema=stress';
};

const env = {
  ...process.env,
  DATABASE_URL: fix(process.env.DATABASE_URL),
  DIRECT_URL: fix(process.env.DIRECT_URL),
};

const r = spawnSync('npx', ['prisma', 'db', 'push', '--skip-generate'], {
  stdio: 'inherit',
  env,
  shell: process.platform === 'win32',
});
process.exit(r.status ?? 1);
