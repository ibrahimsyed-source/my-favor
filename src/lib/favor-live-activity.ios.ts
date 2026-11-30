import type { LiveActivity } from 'expo-widgets';

import type FavorActivityFactory from '../widgets/FavorActivity';
import type { FavorActivityProps } from '../widgets/FavorActivity';
import { registerFavorLiveActivityTokenApi } from '../api/endpoints';
import type { Favor } from '../types';

// iOS lifecycle for the member's lock-screen Live Activity (widgets/
// FavorActivity.tsx). Deliberately start/end-only on the client: the SERVER is
// the single writer of content updates (ETA, progress, status) via APNs
// `liveactivity` pushes, so the activity stays live with the phone locked and
// the client never clobbers a fresher server frame with a staler local one.
//
// One activity per in-flight member favor (the member can hold up to 5), keyed
// by favor id. The ActivityKit push token is registered with the server as soon
// as iOS mints it (POST /api/favors/:id/live-activity).

// The expo-widgets native module only exists in binaries built with the config
// plugin (build 17+). Lazy-require so an older binary — or Expo Go — degrades
// to "no lock-screen card" instead of crashing at boot on the module import.
type Factory = typeof FavorActivityFactory;
let factory: Factory | null | undefined;
function getFactory(): Factory | null {
  if (factory === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      factory = (require('../widgets/FavorActivity') as { default: Factory }).default;
    } catch {
      factory = null;
    }
  }
  return factory;
}

type Entry = {
  activity: LiveActivity<FavorActivityProps>;
  tokenSub: { remove(): void };
  status: string;
};

const entries = new Map<string, Entry>();

// Member-tracking statuses: a pal is attached and approaching/working.
const TRACKED = ['matched', 'enroute', 'arrived', 'in_progress'];

const STATUS_LABEL: Record<string, { statusLabel: string; phase: FavorActivityProps['phase'] }> = {
  matched: { statusLabel: 'is getting ready', phase: 'moving' },
  enroute: { statusLabel: 'is on the way', phase: 'moving' },
  arrived: { statusLabel: 'has arrived', phase: 'arrived' },
  in_progress: { statusLabel: 'is working on your favor', phase: 'working' },
};

// On the first sync after a cold start we can't map surviving lock-screen
// activities back to favor ids (ActivityKit instances carry no readable props),
// so end them all and start fresh ones for whatever is still in flight — the
// server gets new tokens and keeps pushing.
let reconciled = false;

function registerToken(favorId: string, token: string | null) {
  void registerFavorLiveActivityTokenApi(favorId, token).catch(() => undefined);
}

function endEntry(favorId: string, entry: Entry, finalStatus?: string) {
  entries.delete(favorId);
  entry.tokenSub.remove();
  try {
    if (finalStatus === 'pending_release' || finalStatus === 'completed') {
      // Leave a "finished" frame on the lock screen for a few minutes. The
      // inline object matches expo-widgets' after(date) dismissal policy.
      void entry.activity.end({ after: new Date(Date.now() + 10 * 60 * 1000) }, {
        palName: 'Your Favor Pal',
        statusLabel: 'finished your favor',
        etaAt: null,
        progress: 1,
        phase: 'done',
      });
    } else {
      void entry.activity.end('immediate');
    }
  } catch {
    // Best-effort — the server's `end` push dismisses it too.
  }
}

export function syncFavorLiveActivities(
  favors: Favor[],
  palName: (palId?: string | null) => string | undefined,
): void {
  const FavorActivity = getFactory();
  if (!FavorActivity) return;

  if (!reconciled) {
    reconciled = true;
    try {
      for (const orphan of FavorActivity.getInstances()) void orphan.end('immediate');
    } catch {
      // Extension unavailable (e.g. a simulator build without the target).
    }
  }

  const byId = new Map(favors.map((f) => [f.id, f]));

  // End activities whose favor left the tracked window (finished, cancelled,
  // abandoned, or gone from the active list entirely).
  for (const [id, entry] of [...entries]) {
    const f = byId.get(id);
    if (!f || !f.palId || !TRACKED.includes(f.status)) {
      endEntry(id, entry, f?.status);
    }
  }

  // Start activities for newly-tracked favors. No updates for existing ones —
  // content is server-pushed (see module comment).
  for (const f of favors) {
    if (!f.palId || !TRACKED.includes(f.status)) continue;
    if (entries.has(f.id)) {
      entries.get(f.id)!.status = f.status;
      continue;
    }
    const meta = STATUS_LABEL[f.status] ?? STATUS_LABEL.enroute;
    try {
      const activity = FavorActivity.start({
        palName: palName(f.palId) ?? 'Your Favor Pal',
        statusLabel: meta.statusLabel,
        etaAt: null,
        progress: 0,
        phase: meta.phase,
      });
      const tokenSub = activity.addPushTokenListener((ev) => registerToken(f.id, ev.pushToken));
      // The token is often already minted by the time start() returns.
      void activity.getPushToken().then((t) => { if (t) registerToken(f.id, t); }).catch(() => undefined);
      entries.set(f.id, { activity, tokenSub, status: f.status });
    } catch {
      // Starting can fail (Live Activities disabled in Settings, >8 activities,
      // old iOS) — the in-app tracking screen still covers the member.
    }
  }
}

// Logout / session reset: nothing should keep showing on the lock screen.
export function endAllFavorLiveActivities(): void {
  for (const [id, entry] of [...entries]) endEntry(id, entry);
  const FavorActivity = factory ?? null; // never force-load just to clean up
  if (!FavorActivity) return;
  try {
    for (const orphan of FavorActivity.getInstances()) void orphan.end('immediate');
  } catch {
    // Best-effort.
  }
}
