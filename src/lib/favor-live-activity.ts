import type { Favor } from '../types';

// Non-iOS stub (web, Android): Live Activities are an iOS-only surface, so the
// sync is a no-op everywhere else. The real implementation lives in
// favor-live-activity.ios.ts (Metro picks it on iOS) — keep both exports in
// lockstep.

export function syncFavorLiveActivities(
  _favors: Favor[],
  _palName: (palId?: string | null) => string | undefined,
): void {}

export function endAllFavorLiveActivities(): void {}
