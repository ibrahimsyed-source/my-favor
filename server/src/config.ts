import 'dotenv/config';
import { z } from 'zod';

// ---------------------------------------------------------------------------
// Environment validation. The server REFUSES TO BOOT with an invalid or
// insecure config — this is a security control, not a convenience. In
// particular, weak/placeholder JWT secrets are rejected in production.
// ---------------------------------------------------------------------------

const isProd = process.env.NODE_ENV === 'production';

const rawSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGINS: z.string().default('http://localhost:8081'),
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(1),
  JWT_REFRESH_SECRET: z.string().min(1),
  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  OTP_DEV_RETURN: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  OTP_TTL_MINUTES: z.coerce.number().int().positive().default(10),
  STRIPE_SECRET_KEY: z.string().optional().default(''),
  STRIPE_WEBHOOK_SECRET: z.string().optional().default(''),
  // Email delivery for OTP codes (Resend). Leave blank in dev (codes are logged).
  RESEND_API_KEY: z.string().optional().default(''),
  OTP_FROM_EMAIL: z.string().optional().default('My Favor <onboarding@resend.dev>'),
  // When true, a missing/sandbox email provider is a HARD boot failure in prod
  // (the safe default for a real launch). Left OFF for now so deploys aren't
  // blocked before Resend is configured — set REQUIRE_EMAIL_PROVIDER=true in the
  // Render dashboard once RESEND_API_KEY + a verified sender are in place, and
  // the strict check comes back with no code change.
  REQUIRE_EMAIL_PROVIDER: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  // Operational gates surfaced to the app via GET /api/config (flip without a
  // code change on the next boot). MAINTENANCE_MODE takes the app to a
  // maintenance screen; MIN_APP_VERSION forces an update below that version.
  MAINTENANCE_MODE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  MIN_APP_VERSION: z.string().optional().default('0.0.0'),
  // Server-side Google Maps Platform key (Places Autocomplete + Geocoding) for
  // the /api/geo proxy routes. Kept out of the app bundle on purpose — the
  // client's EXPO_PUBLIC key stays restricted to the Static Maps image API.
  // Leave blank in dev: the geo routes then return empty results and the app
  // degrades to free-typed addresses.
  GOOGLE_MAPS_SERVER_KEY: z.string().optional().default(''),
  // Supabase Storage for image uploads (favor photos + avatars) via the
  // /api/uploads proxy. The service-role key stays server-only — the client
  // never talks to Supabase directly. Leave blank to disable uploads: the
  // route soft-degrades to 503 and the app hides photo/avatar upload.
  SUPABASE_URL: z.string().optional().default(''),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional().default(''),
  // APNs auth-key credentials for lock-screen Live Activity pushes (the ONLY
  // push path that can update an ActivityKit activity — Expo's push service
  // can't). Create a Key with the Apple Push Notifications service enabled at
  // developer.apple.com ▸ Keys; APNS_PRIVATE_KEY is the .p8 file's contents
  // (literal \n escapes are fine). Leave blank to disable: Live Activities
  // then show their start frame only and the in-app tracking still works.
  APNS_TEAM_ID: z.string().optional().default(''),
  APNS_KEY_ID: z.string().optional().default(''),
  APNS_PRIVATE_KEY: z.string().optional().default(''),
  APNS_BUNDLE_ID: z.string().optional().default('com.myfavorapp.app'),
  // true = api.sandbox.push.apple.com (local dev builds). TestFlight and the
  // App Store use PRODUCTION APNs — leave false on Render.
  APNS_USE_SANDBOX: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});

const parsed = rawSchema.safeParse(process.env);
if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error('❌ Invalid environment configuration:\n', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const env = parsed.data;

// Reject weak secrets. A short or obviously-placeholder secret defeats JWT
// security entirely, so we fail hard rather than start in an insecure state.
const WEAK = /replace|changeme|secret|password|example/i;
function assertStrongSecret(name: string, value: string) {
  const tooShort = value.length < 32;
  const placeholder = WEAK.test(value);
  if (isProd && (tooShort || placeholder)) {
    // eslint-disable-next-line no-console
    console.error(`❌ ${name} is too weak for production (needs a long, random value).`);
    process.exit(1);
  }
  if (tooShort || placeholder) {
    // eslint-disable-next-line no-console
    console.warn(`⚠️  ${name} looks weak — fine for local dev, NEVER use in production.`);
  }
}
assertStrongSecret('JWT_ACCESS_SECRET', env.JWT_ACCESS_SECRET);
assertStrongSecret('JWT_REFRESH_SECRET', env.JWT_REFRESH_SECRET);

if (isProd && env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
  // eslint-disable-next-line no-console
  console.error('❌ JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must differ.');
  process.exit(1);
}

if (isProd && env.OTP_DEV_RETURN) {
  // eslint-disable-next-line no-console
  console.error('❌ OTP_DEV_RETURN must be false in production (codes would be exposed).');
  process.exit(1);
}

export const config = {
  isProd,
  nodeEnv: env.NODE_ENV,
  port: env.PORT,
  corsOrigins: env.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean),
  databaseUrl: env.DATABASE_URL,
  jwt: {
    accessSecret: env.JWT_ACCESS_SECRET,
    refreshSecret: env.JWT_REFRESH_SECRET,
    accessTtl: env.ACCESS_TOKEN_TTL,
    refreshTtlDays: env.REFRESH_TOKEN_TTL_DAYS,
  },
  otp: {
    devReturn: env.OTP_DEV_RETURN,
    ttlMinutes: env.OTP_TTL_MINUTES,
  },
  stripe: {
    secretKey: env.STRIPE_SECRET_KEY,
    webhookSecret: env.STRIPE_WEBHOOK_SECRET,
    enabled: env.STRIPE_SECRET_KEY.length > 0,
  },
  email: {
    resendApiKey: env.RESEND_API_KEY,
    from: env.OTP_FROM_EMAIL,
    enabled: env.RESEND_API_KEY.length > 0,
  },
  app: {
    maintenance: env.MAINTENANCE_MODE,
    minVersion: env.MIN_APP_VERSION,
  },
  maps: {
    serverKey: env.GOOGLE_MAPS_SERVER_KEY,
    enabled: env.GOOGLE_MAPS_SERVER_KEY.length > 0,
  },
  apns: {
    teamId: env.APNS_TEAM_ID,
    keyId: env.APNS_KEY_ID,
    // .p8 keys pasted into env dashboards usually arrive with literal "\n"
    // sequences — normalize them back into real newlines for the signer.
    privateKey: env.APNS_PRIVATE_KEY.replace(/\\n/g, '\n'),
    bundleId: env.APNS_BUNDLE_ID,
    sandbox: env.APNS_USE_SANDBOX,
    enabled:
      env.APNS_TEAM_ID.length > 0 && env.APNS_KEY_ID.length > 0 && env.APNS_PRIVATE_KEY.length > 0,
  },
  uploads: {
    // Trailing slash trimmed so route code can safely join `${url}/storage/...`.
    url: env.SUPABASE_URL.replace(/\/+$/, ''),
    serviceKey: env.SUPABASE_SERVICE_ROLE_KEY,
    enabled: env.SUPABASE_URL.length > 0 && env.SUPABASE_SERVICE_ROLE_KEY.length > 0,
  },
} as const;

// In production you need a real way to deliver OTP codes (dev-return is blocked
// above). With no email provider AND no dev-return, every signup/login/reset
// generates a code that can never reach the user — a silently broken auth path.
// This is HARD-FAILED only when REQUIRE_EMAIL_PROVIDER=true (the launch default);
// otherwise it warns loudly and boots, so deploys aren't blocked before Resend
// is wired up. Re-enable strictness with that one env flag once RESEND is set.
function emailMisconfig(msg: string) {
  if (env.REQUIRE_EMAIL_PROVIDER) {
    // eslint-disable-next-line no-console
    console.error('❌ ' + msg + ' (REQUIRE_EMAIL_PROVIDER=true) — refusing to boot.');
    process.exit(1);
  }
  // eslint-disable-next-line no-console
  console.warn('⚠️  ' + msg + ' Booting anyway; set REQUIRE_EMAIL_PROVIDER=true to enforce.');
}
// Maps is softer than email (the app degrades to free-typed addresses), but a
// silent blank key in prod re-creates the "every favor pinned to the demo
// point" bug — make it loud in the boot log.
if (isProd && !env.GOOGLE_MAPS_SERVER_KEY) {
  // eslint-disable-next-line no-console
  console.warn(
    '⚠️  GOOGLE_MAPS_SERVER_KEY is not set — /api/geo returns empty results: no address autocomplete, and confirmed addresses fall back to the demo coordinates.',
  );
}

// Uploads degrade softly (the /api/uploads route 503s and the app hides
// photo/avatar upload), but a silently-blank pair in prod means no favor photos
// or avatars at all — make it loud in the boot log (like maps.serverKey above).
// Live Activities degrade softly (the lock-screen card just never moves past
// its start frame), but that reads as "broken tracking" to a member — be loud.
if (isProd && !(env.APNS_TEAM_ID && env.APNS_KEY_ID && env.APNS_PRIVATE_KEY)) {
  // eslint-disable-next-line no-console
  console.warn(
    '⚠️  APNS_TEAM_ID / APNS_KEY_ID / APNS_PRIVATE_KEY not set — lock-screen Live Activities will not receive ETA/status updates.',
  );
}

if (isProd && (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY)) {
  // eslint-disable-next-line no-console
  console.warn(
    '⚠️  SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set — /api/uploads returns 503: favor photos and avatar uploads are disabled.',
  );
}

if (isProd && !env.RESEND_API_KEY) {
  emailMisconfig('No RESEND_API_KEY set in production — OTP codes cannot be delivered, so users cannot sign up, log in, or reset a password.');
}
// The Resend sandbox sender only delivers to the account owner, so a prod deploy
// still using it would silently fail for real users.
else if (isProd && /onboarding@resend\.dev/i.test(env.OTP_FROM_EMAIL)) {
  emailMisconfig('OTP_FROM_EMAIL is still the Resend sandbox sender (onboarding@resend.dev), which only delivers to the Resend account owner. Set a verified sending-domain address.');
}
