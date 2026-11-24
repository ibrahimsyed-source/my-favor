// Boot the API server against the throwaway `stress` Postgres schema on :4001,
// with every external service BLANKED (no real emails, no Stripe, no Google
// quota, no Supabase storage) — the mock/soft-degrade paths take over.
//
//   node scripts/stress/run-server-stress.mjs

import { config } from 'dotenv';
import { spawn } from 'node:child_process';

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
  PORT: '4001',
  NODE_ENV: 'development',
  STRIPE_SECRET_KEY: '',
  STRIPE_WEBHOOK_SECRET: '',
  RESEND_API_KEY: '',
  GOOGLE_MAPS_SERVER_KEY: '',
  SUPABASE_URL: '',
  SUPABASE_SERVICE_ROLE_KEY: '',
};

const child = spawn('npx', ['tsx', 'src/index.ts'], {
  stdio: 'inherit',
  env,
  shell: process.platform === 'win32',
});
child.on('exit', (code) => process.exit(code ?? 1));
