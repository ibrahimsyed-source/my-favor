import { prisma } from '../db';
import { config } from '../config';
import { haversineMiles } from './geo';
import { sendLiveActivityPush } from './apns';
import { getRoute } from '../routes/geo.routes';

// Content driver for the member's lock-screen Live Activity. The member's app
// STARTS the activity and registers its ActivityKit token (POST /api/favors/
// :id/live-activity); from then on this module is the single writer of frames —
// ETA + progress from the pal's GPS stream, phase changes from the favor
// lifecycle — delivered over APNs so the card keeps moving while the member's
// phone is locked. Everything here is called with `void` off the request hot
// paths and must never throw into a handler.

// Props shape consumed by src/widgets/FavorActivity.tsx (client).
type FavorActivityProps = {
  palName: string;
  statusLabel: string;
  etaAt: number | null;
  progress: number;
  phase: 'moving' | 'arrived' | 'working' | 'done' | 'cancelled';
};

const PHASE: Record<string, { statusLabel: string; phase: FavorActivityProps['phase'] }> = {
  matched: { statusLabel: 'is getting ready', phase: 'moving' },
  enroute: { statusLabel: 'is on the way', phase: 'moving' },
  arrived: { statusLabel: 'has arrived', phase: 'arrived' },
  in_progress: { statusLabel: 'is working on your favor', phase: 'working' },
};

export type LiveActivityEndKind = 'completed' | 'cancelled' | 'abandoned';

const END_FRAME: Record<LiveActivityEndKind, { statusLabel: string; phase: FavorActivityProps['phase'] }> = {
  completed: { statusLabel: 'finished your favor', phase: 'done' },
  cancelled: { statusLabel: '— this favor was cancelled', phase: 'cancelled' },
  abandoned: { statusLabel: 'had to step back — your favor is open again', phase: 'cancelled' },
};

// Location-driven frames are throttled well inside Apple's Live Activity push
// budget (NSSupportsLiveActivitiesFrequentUpdates is enabled): at most one per
// PUSH_MIN_MS, with the billed Routes API ETA refreshed at most once per
// ROUTE_MIN_MS — between refreshes the widget's relative-date ETA counts down
// on its own. In-memory per-favor state: a Render restart just re-seeds it on
// the next GPS ping (progress survives via Favor.liveActivityStartMiles).
const PUSH_MIN_MS = 30_000;
const ROUTE_MIN_MS = 90_000;

type LaState = {
  lastPushAt: number;
  lastRouteAt: number;
  etaAtMs: number | null;
  palName: string | null;
};

const states = new Map<string, LaState>();

function stateFor(favorId: string): LaState {
  let st = states.get(favorId);
  if (!st) {
    st = { lastPushAt: 0, lastRouteAt: 0, etaAtMs: null, palName: null };
    states.set(favorId, st);
  }
  return st;
}

async function palFirstName(st: LaState, palId: string): Promise<string> {
  if (st.palName) return st.palName;
  const pal = await prisma.user.findUnique({ where: { id: palId }, select: { firstName: true } });
  st.palName = pal?.firstName || 'Your Favor Pal';
  return st.palName;
}

// A dead token ('gone') means the member dismissed the activity or removed the
// app — stop pushing to it.
async function pushOrRetire(favorId: string, token: string, push: Parameters<typeof sendLiveActivityPush>[1]) {
  const result = await sendLiveActivityPush(token, push);
  if (result === 'gone') {
    states.delete(favorId);
    await prisma.favor
      .updateMany({ where: { id: favorId }, data: { liveActivityToken: null, liveActivityStartMiles: null } })
      .catch(() => undefined);
  }
}

// Called (void) from the pal's GPS stream: POST /api/favors/:id/location.
export async function laOnLocation(favorId: string, palId: string, lat: number, lng: number): Promise<void> {
  try {
    if (!config.apns.enabled) return;
    const st = stateFor(favorId);
    const now = Date.now();
    // Cheap in-memory gate first so the ~5s GPS stream doesn't even pay a DB
    // read per ping.
    if (now - st.lastPushAt < PUSH_MIN_MS) return;

    const favor = await prisma.favor.findUnique({
      where: { id: favorId },
      select: {
        palId: true, status: true, liveActivityToken: true, liveActivityStartMiles: true,
        locationLat: true, locationLng: true,
      },
    });
    if (!favor || favor.palId !== palId || !favor.liveActivityToken) return;
    // Approach frames only — arrived/in_progress frames come from laOnStatus.
    const meta = PHASE[favor.status];
    if (!meta || meta.phase !== 'moving') return;

    const remaining = haversineMiles(lat, lng, favor.locationLat, favor.locationLng);
    // Pin the approach distance at the first (or farthest) fix so progress is a
    // stable share of the real trip, not of wherever the server last restarted.
    let startMiles = favor.liveActivityStartMiles;
    if (startMiles == null || remaining > startMiles + 0.05) {
      startMiles = remaining;
      await prisma.favor.updateMany({ where: { id: favorId }, data: { liveActivityStartMiles: startMiles } });
    }
    const progress = startMiles > 0.02 ? Math.max(0, Math.min(1, 1 - remaining / startMiles)) : 1;

    if (now - st.lastRouteAt >= ROUTE_MIN_MS) {
      st.lastRouteAt = now;
      const route = await getRoute(lat, lng, favor.locationLat, favor.locationLng).catch(() => null);
      if (route && route.durationSec > 0) st.etaAtMs = now + route.durationSec * 1000;
      else if (!route && !config.maps.enabled) {
        // No Routes API: honest rough estimate at city driving pace (~22 mph)
        // beats a lock screen with no ETA at all.
        st.etaAtMs = now + Math.max(1, Math.round((remaining / 22) * 60)) * 60 * 1000;
      }
    }

    st.lastPushAt = now;
    await pushOrRetire(favorId, favor.liveActivityToken, {
      event: 'update',
      timestamp: Math.floor(now / 1000),
      props: {
        palName: await palFirstName(st, palId),
        statusLabel: meta.statusLabel,
        etaAt: st.etaAtMs,
        progress,
        phase: meta.phase,
      } satisfies FavorActivityProps,
    });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('laOnLocation failed:', err);
  }
}

// Called (void) when the pal advances the favor (enroute/arrived/in_progress).
export async function laOnStatus(favorId: string, status: string): Promise<void> {
  try {
    if (!config.apns.enabled) return;
    const meta = PHASE[status];
    if (!meta) return;
    const favor = await prisma.favor.findUnique({
      where: { id: favorId },
      select: {
        palId: true, liveActivityToken: true, liveActivityStartMiles: true,
        palLat: true, palLng: true, locationLat: true, locationLng: true,
      },
    });
    if (!favor?.liveActivityToken || !favor.palId) return;
    const st = stateFor(favorId);
    const now = Date.now();

    let progress = 1;
    let etaAt: number | null = null;
    if (meta.phase === 'moving') {
      const start = favor.liveActivityStartMiles;
      if (favor.palLat != null && favor.palLng != null && start != null && start > 0.02) {
        const remaining = haversineMiles(favor.palLat, favor.palLng, favor.locationLat, favor.locationLng);
        progress = Math.max(0, Math.min(1, 1 - remaining / start));
      } else {
        progress = 0;
      }
      etaAt = st.etaAtMs;
    }

    st.lastPushAt = now;
    await pushOrRetire(favorId, favor.liveActivityToken, {
      event: 'update',
      timestamp: Math.floor(now / 1000),
      props: {
        palName: await palFirstName(st, favor.palId),
        statusLabel: meta.statusLabel,
        etaAt,
        progress,
        phase: meta.phase,
      } satisfies FavorActivityProps,
    });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('laOnStatus failed:', err);
  }
}

// Called (void) from every terminal transition: finish (completed), member
// cancel (cancelled), pal abandon (abandoned). Sends the final frame, then
// clears the stored token — the activity is over either way.
export async function laEnd(favorId: string, kind: LiveActivityEndKind): Promise<void> {
  try {
    const favor = await prisma.favor.findUnique({
      where: { id: favorId },
      select: { palId: true, liveActivityToken: true },
    });
    const token = favor?.liveActivityToken;
    const st = states.get(favorId);
    states.delete(favorId);
    if (!token) return;
    // Clear FIRST: a token for an ended activity must not outlive this call
    // even if the push below fails (the client ends its activity locally too).
    await prisma.favor
      .updateMany({ where: { id: favorId }, data: { liveActivityToken: null, liveActivityStartMiles: null } })
      .catch(() => undefined);
    if (!config.apns.enabled) return;

    const frame = END_FRAME[kind];
    const nowSec = Math.floor(Date.now() / 1000);
    let palName = st?.palName ?? null;
    if (!palName && favor?.palId) {
      const pal = await prisma.user.findUnique({ where: { id: favor.palId }, select: { firstName: true } });
      palName = pal?.firstName ?? null;
    }
    await sendLiveActivityPush(token, {
      event: 'end',
      timestamp: nowSec,
      // A finished favor lingers on the lock screen for 10 minutes; a
      // cancelled/abandoned one leaves immediately (dismissal date in the past).
      dismissalDate: kind === 'completed' ? nowSec + 600 : nowSec,
      props: {
        palName: palName ?? 'Your Favor Pal',
        statusLabel: frame.statusLabel,
        etaAt: null,
        progress: 1,
        phase: frame.phase,
      } satisfies FavorActivityProps,
    });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('laEnd failed:', err);
  }
}
