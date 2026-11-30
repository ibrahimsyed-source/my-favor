import http2 from 'node:http2';

import jwt from 'jsonwebtoken';

import { config } from '../config';

// Direct APNs client for Live Activity pushes. ActivityKit activities can ONLY
// be updated through APNs `liveactivity` pushes — Expo's push service (lib/
// push.ts) has no path to them — so this is the one place the server talks to
// Apple itself. HTTP/2 is mandatory (APNs rejects HTTP/1.1), hence node:http2
// instead of fetch. All of it is best-effort: a push failure must never break
// the favor lifecycle.

const APNS_HOST_PROD = 'https://api.push.apple.com';
const APNS_HOST_SANDBOX = 'https://api.sandbox.push.apple.com';

// Apple requires provider JWTs to be reused for 20–60 minutes (minting one per
// push is explicitly rejected). Refresh at 45.
const JWT_TTL_MS = 45 * 60 * 1000;
let cachedToken: { token: string; mintedAt: number } | null = null;

function providerJwt(): string {
  const now = Date.now();
  if (cachedToken && now - cachedToken.mintedAt < JWT_TTL_MS) return cachedToken.token;
  const token = jwt.sign({}, config.apns.privateKey, {
    algorithm: 'ES256',
    issuer: config.apns.teamId,
    keyid: config.apns.keyId,
  });
  cachedToken = { token, mintedAt: now };
  return token;
}

export type LiveActivityEvent = 'update' | 'end';

export interface LiveActivityPush {
  event: LiveActivityEvent;
  // The widget's content-state props (client type FavorActivityProps).
  props: Record<string, unknown>;
  // Unix SECONDS the frame was generated — ActivityKit drops frames older than
  // the last applied one, so this must be monotonic per activity.
  timestamp?: number;
  // For 'end': when the final frame should leave the lock screen (unix seconds).
  dismissalDate?: number;
}

// The content-state key the widget extension looks up — must match the name
// passed to createLiveActivity() in src/widgets/FavorActivity.tsx.
export const LIVE_ACTIVITY_NAME = 'FavorActivity';

// Pure payload builder, exported for tests.
export function buildLiveActivityPayload(push: LiveActivityPush): Record<string, unknown> {
  return {
    aps: {
      timestamp: push.timestamp ?? Math.floor(Date.now() / 1000),
      event: push.event,
      'content-state': {
        name: LIVE_ACTIVITY_NAME,
        props: JSON.stringify(push.props),
      },
      ...(push.event === 'end' && push.dismissalDate ? { 'dismissal-date': push.dismissalDate } : {}),
    },
  };
}

export type ApnsSendResult = 'sent' | 'gone' | 'failed' | 'disabled';

// Send one Live Activity push. 'gone' means APNs says the token is dead
// (activity dismissed / app removed) — the caller should clear the stored
// token and stop pushing.
export function sendLiveActivityPush(
  deviceToken: string,
  push: LiveActivityPush,
): Promise<ApnsSendResult> {
  if (!config.apns.enabled) return Promise.resolve('disabled');

  let auth: string;
  try {
    auth = providerJwt();
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('APNs provider JWT signing failed (check APNS_PRIVATE_KEY):', err);
    return Promise.resolve('failed');
  }

  const host = config.apns.sandbox ? APNS_HOST_SANDBOX : APNS_HOST_PROD;
  const body = JSON.stringify(buildLiveActivityPayload(push));

  return new Promise<ApnsSendResult>((resolve) => {
    const client = http2.connect(host);
    let settled = false;
    const finish = (result: ApnsSendResult) => {
      if (settled) return;
      settled = true;
      client.close();
      resolve(result);
    };

    // A hung connection must not pile up pending promises behind a GPS stream.
    const timer = setTimeout(() => finish('failed'), 10_000);
    client.on('error', (err) => {
      // eslint-disable-next-line no-console
      console.warn('APNs connection error:', err.message);
      clearTimeout(timer);
      finish('failed');
    });

    const req = client.request({
      ':method': 'POST',
      ':path': `/3/device/${deviceToken}`,
      authorization: `bearer ${auth}`,
      'apns-topic': `${config.apns.bundleId}.push-type.liveactivity`,
      'apns-push-type': 'liveactivity',
      'apns-priority': '10',
      'apns-expiration': '0', // a stale frame is worthless — don't queue it
      'content-type': 'application/json',
    });

    let status = 0;
    let responseBody = '';
    req.on('response', (headers) => {
      status = Number(headers[':status'] ?? 0);
    });
    req.setEncoding('utf8');
    req.on('data', (chunk: string) => { responseBody += chunk; });
    req.on('end', () => {
      clearTimeout(timer);
      if (status === 200) return finish('sent');
      let reason = '';
      try { reason = (JSON.parse(responseBody) as { reason?: string }).reason ?? ''; } catch { /* opaque */ }
      // eslint-disable-next-line no-console
      console.warn(`APNs push rejected (${status}${reason ? ` ${reason}` : ''})`);
      // 410 Unregistered = token is permanently dead. BadDeviceToken usually
      // means an environment mismatch (sandbox token against prod, or vice
      // versa) but the token is equally unusable from here either way.
      finish(status === 410 || reason === 'BadDeviceToken' ? 'gone' : 'failed');
    });
    req.on('error', (err) => {
      // eslint-disable-next-line no-console
      console.warn('APNs request error:', err.message);
      clearTimeout(timer);
      finish('failed');
    });
    req.end(body);
  });
}
