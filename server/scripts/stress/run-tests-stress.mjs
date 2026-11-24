// Run the server test suite against the throwaway `stress` Postgres schema.
//
// server/.env points at the PROD database — running `npm test` directly writes
// test junk into prod. This wrapper loads .env, appends `schema=stress` to
// DATABASE_URL/DIRECT_URL (the same isolation the flood harness uses), and
// spawns the suite with that env. Secrets never touch stdout.
//
//   node scripts/stress/run-tests-stress.mjs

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

const r = spawnSync('npx', ['tsx', 'tests/api.test.ts'], {
  stdio: 'inherit',
  env,
  shell: process.platform === 'win32',
});
process.exit(r.status ?? 1);
