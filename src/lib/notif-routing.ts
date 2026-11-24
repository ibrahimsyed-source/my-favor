import type { RootStackParamList } from '../navigation/types';
import type { Favor, User } from '../types';

// Shared notification-tap routing — used by BOTH the push-tap listener
// (navigation/index.tsx) and the in-app Activity list (screens/notifications.tsx)
// so the two can never drift. Kept in lib/ (not navigation/index.tsx) to avoid a
// circular import: navigation imports the notifications screen, which imports
// this.

export type NotificationSlots = {
  activeMemberFavors: Favor[]; // the member can have several active favors at once
  activePalFavor: Favor | null;
  user: User | null;
};

export const LIVE_PAL_STATUSES = ['matched', 'enroute', 'arrived', 'in_progress'];

const palJobScreen = (f: Favor): keyof RootStackParamList =>
  f.status === 'arrived' || f.status === 'in_progress' ? 'PalFavorInProgress' : 'Navigation';

// Decide where a notification tap should land, given its data payload and the
// viewer's current active favors. Every favor-lifecycle notification carries a
// favorId, so this routes to the EXACT favor it's about — and, because a member
// can have several active favors, the member destinations carry {favorId} so the
// tracking / searching screen opens the right one.
export function routeForNotificationTap(
  data: Record<string, unknown>,
  { activeMemberFavors, activePalFavor, user }: NotificationSlots,
): { name: keyof RootStackParamList; params?: object } | null {
  const favorId = typeof data.favorId === 'string' ? data.favorId : undefined;
  const palIsThis = !!favorId && activePalFavor?.id === favorId;
  // The specific member favor this notification is about (by id), else the
  // primary active one as a fallback.
  const memberFavor = favorId
    ? activeMemberFavors.find((f) => f.id === favorId)
    : activeMemberFavors[0];
  const memberIsThis = !!favorId && !!activeMemberFavors.find((f) => f.id === favorId);
  const trackParams = favorId ? { favorId } : undefined;
  switch (data.type) {
    case 'message':
      return typeof data.threadId === 'string'
        ? { name: 'MessageThread', params: { threadId: data.threadId } }
        : { name: 'Messages' };
    case 'new_favor':
      return favorId ? { name: 'PalFavorDetail', params: { favorId } } : { name: 'BrowseFavors' };
    case 'review':
      // A review you received → your own reviews list.
      return { name: 'MyReviews' };
    case 'almost_here':
      // Member-only "pal is close" — the member's tracking screen for that favor.
      if (memberIsThis || activeMemberFavors.length > 0) return { name: 'FavorTracking', params: trackParams };
      return { name: 'History' };
    case 'match':
    case 'arrived':
      if (palIsThis && LIVE_PAL_STATUSES.includes(activePalFavor!.status)) {
        return { name: palJobScreen(activePalFavor!) };
      }
      if (memberIsThis) return { name: 'FavorTracking', params: trackParams };
      // Fallbacks (favor not loaded — rare after the listener's refreshActive):
      // prefer a live pal job, then the member's tracked favor.
      if (activePalFavor && LIVE_PAL_STATUSES.includes(activePalFavor.status)) {
        return { name: palJobScreen(activePalFavor) };
      }
      if (activeMemberFavors.length > 0) return { name: 'FavorTracking', params: trackParams };
      if (activePalFavor?.status === 'pending_release') return { name: 'PalAwaitingRelease' };
      return { name: 'History' };
    case 'release_request':
      if (memberIsThis || activeMemberFavors.some((f) => f.status === 'pending_release')) {
        return { name: 'FavorTracking', params: trackParams };
      }
      return { name: 'History' };
    case 'released':
      return { name: 'Earnings' };
    case 'cancellation':
    case 'no_pal':
      if (memberIsThis) return { name: 'FavorTracking', params: trackParams };
      return { name: 'History' };
    case 'offer':
      // An offer on one of MY requests → review it on Searching for that favor.
      if (memberIsThis || memberFavor?.status === 'requested') return { name: 'Searching', params: trackParams };
      if (user?.role === 'pal') {
        return favorId ? { name: 'PalFavorDetail', params: { favorId } } : { name: 'BrowseFavors' };
      }
      return { name: 'History' };
    default:
      return null; // 'general' / unknown — opening the app is enough
  }
}
