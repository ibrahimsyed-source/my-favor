import { apiRequest } from './client';
import {
  User, Favor, FavorOffer, PaymentCard, Transaction, Thread, Message, AppNotification, Role, UserStatus, Review,
} from '../types';

// Typed wrappers over the backend routes. Response shapes mirror the server's
// serializers (server/src/lib/serialize.ts), which were built to match the
// app's domain types in src/types.

type Session = { user: User; accessToken: string; refreshToken: string };

// --- app config (public, no auth) — maintenance + minimum-version gate ---
export const getConfigApi = () =>
  apiRequest<{ maintenance: boolean; minVersion: string }>('/api/config');

// --- auth ---
export const signupApi = (data: {
  firstName: string; lastName: string; email: string; phone: string; password: string; role?: Role;
  ageAffirmed: boolean; acceptedTerms: boolean; dateOfBirth?: string;
}) => apiRequest<{ userId: string; destination: string; otpSent: boolean; devCode?: string }>('/api/auth/signup', { method: 'POST', body: data });

export const verifyOtpApi = (destination: string, code: string) =>
  apiRequest<Session>('/api/auth/verify-otp', { method: 'POST', body: { destination, code } });

export const resendOtpApi = (destination: string, purpose: 'signup' | 'login' | 'reset' = 'signup') =>
  apiRequest<{ otpSent: boolean; devCode?: string }>('/api/auth/resend-otp', { method: 'POST', body: { destination, purpose } });

export const loginApi = (email: string, password: string) =>
  apiRequest<Session>('/api/auth/login', { method: 'POST', body: { email, password } });

export const logoutApi = (refreshToken: string) =>
  apiRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST', body: { refreshToken } });

// The server revokes every session on a password change and returns a fresh
// token pair for THIS device — the caller must persist it via setSession.
export const changePasswordApi = (currentPassword: string, newPassword: string) =>
  apiRequest<{ ok: boolean; accessToken: string; refreshToken: string }>('/api/auth/change-password', { method: 'POST', auth: true, body: { currentPassword, newPassword } });

export const forgotPasswordApi = (email: string) =>
  apiRequest<{ otpSent: boolean; devCode?: string }>('/api/auth/forgot-password', { method: 'POST', body: { email } });

export const resetPasswordApi = (email: string, code: string, password: string) =>
  apiRequest<{ ok: boolean }>('/api/auth/reset-password', { method: 'POST', body: { email, code, password } });

export const deleteAccountApi = () =>
  apiRequest<{ ok: boolean }>('/api/auth/account', { method: 'DELETE', auth: true });

// --- profile ---
export const getMeApi = () => apiRequest<{ user: User }>('/api/profile/me', { auth: true });
// `null` is allowed on the pal-home fields specifically — sending null CLEARS
// the stored home (the only way back to the "see favors everywhere" state).
// Omit then re-add those keys so the null widens the type instead of being
// intersected away.
export const updateProfileApi = (
  patch: Omit<Partial<User>, 'palHomeLat' | 'palHomeLng' | 'palHomeAddress'>
    & { palHomeLat?: number | null; palHomeLng?: number | null; palHomeAddress?: string | null },
) => apiRequest<{ user: User }>('/api/profile/me', { method: 'PATCH', auth: true, body: patch });
export const setRoleApi = (role: Role) =>
  apiRequest<{ user: User }>('/api/profile/role', { method: 'POST', auth: true, body: { role } });
// Submit the pal vetting application (Driver Information). On success the returned
// user has palVerified=true, unlocking favor acceptance. No SSN is collected.
export const verifyPalApi = (data: {
  legalFirstName: string; legalLastName: string; dateOfBirth: string; consent: boolean;
}) => apiRequest<{ user: User }>('/api/profile/verify-pal', { method: 'POST', auth: true, body: data });
export const setStatusApi = (status: UserStatus) =>
  apiRequest<{ user: User }>('/api/profile/status', { method: 'POST', auth: true, body: { status } });
// Record acceptance of the independent-contractor Favor Pal Agreement. The pal
// prefs (radius / home / notifyFavors) instead ride the existing PATCH /me
// (updateProfileApi); only this acceptance is its own endpoint — it stamps
// palAgreementAt + palAgreementVersion and gates auto-approval in verify-pal.
export const acceptPalAgreementApi = (version: string) =>
  apiRequest<{ user: User }>('/api/profile/accept-pal-agreement', { method: 'POST', auth: true, body: { version } });
// Register (or clear, with null) this device's Expo push token on the profile so
// the server can deliver favor-lifecycle push notifications.
export const updatePushTokenApi = (pushToken: string | null) =>
  apiRequest<{ user: User }>('/api/profile/push-token', { method: 'PATCH', auth: true, body: { pushToken } });
export const getPalsApi = () => apiRequest<{ pals: Partial<User>[] }>('/api/profile/pals', { auth: true });
export const getPalApi = (id: string) => apiRequest<{ pal: Partial<User> }>(`/api/profile/pals/${id}`, { auth: true });
export const getPalReviewsApi = (id: string) => apiRequest<{ reviews: Review[] }>(`/api/profile/pals/${id}/reviews`, { auth: true });
// A favor member as seen by pals deciding whether to take their favor.
export type MemberProfile = {
  id: string; firstName: string; lastName: string; avatar?: string; bio?: string;
  city?: string; state?: string; memberRating: number; completedFavors: number; memberSince: number;
  instagram?: string; tiktok?: string; twitter?: string; socialLink?: string;
};
export const getMemberApi = (id: string) =>
  apiRequest<{ member: MemberProfile }>(`/api/profile/members/${id}`, { auth: true });
export const getMemberReviewsApi = (id: string) =>
  apiRequest<{ reviews: Review[] }>(`/api/profile/members/${id}/reviews`, { auth: true });

// --- geo (server-side Google Maps proxy; see server geo.routes.ts) ---
export type AddressSuggestion = { id: string; description: string };
export type GeoLocation = { lat: number; lng: number; address: string };
// Address suggestions while the member types (debounce on the caller side —
// every call spends server-key quota).
export const suggestAddressesApi = (q: string) =>
  apiRequest<{ suggestions: AddressSuggestion[] }>(`/api/geo/suggest?q=${encodeURIComponent(q)}`, { auth: true });
// Resolve a suggestion (its place id) into coordinates + canonical address.
export const resolvePlaceApi = (placeId: string) =>
  apiRequest<{ location: GeoLocation | null }>(`/api/geo/resolve?placeId=${encodeURIComponent(placeId)}`, { auth: true });
// Forward-geocode a free-typed address (Confirm pressed without picking a suggestion).
export const geocodeServerApi = (q: string) =>
  apiRequest<{ location: GeoLocation | null }>(`/api/geo/geocode?q=${encodeURIComponent(q)}`, { auth: true });
// Reverse-geocode a map-pan position into a display address.
export const reverseGeocodeApi = (lat: number, lng: number) =>
  apiRequest<{ location: GeoLocation | null }>(`/api/geo/reverse?lat=${lat}&lng=${lng}`, { auth: true });
// Driving route origin -> destination via the server's Routes API proxy.
// `polyline` is a Google encoded polyline (decode with lib/geo decodePolyline).
// route is null whenever the server can't produce one (maps disabled, Google
// error/empty, timeout) — callers fall back to straight-line estimates.
export type DirectionsRoute = { polyline: string; durationSec: number; distanceMeters: number };
export const getDirectionsApi = (olat: number, olng: number, dlat: number, dlng: number) =>
  apiRequest<{ route: DirectionsRoute | null }>(
    `/api/geo/directions?olat=${olat}&olng=${olng}&dlat=${dlat}&dlng=${dlng}`,
    { auth: true },
  );

// --- uploads (server-side Supabase Storage proxy; see server uploads.routes.ts) ---
export type UploadContentType = 'image/jpeg' | 'image/png' | 'image/webp';
// `data` is the base64 payload, with or without a data: prefix. Decoded size
// capped at 6MB (400). Returns the public https URL. 503 when the server has
// no storage configured (soft degrade — surface the message to the user).
export const uploadImageApi = (body: { data: string; contentType: UploadContentType; kind: 'favor' | 'avatar' }) =>
  // 60s: a multi-MB base64 body on a slow uplink legitimately outlives the
  // default 15s transport timeout.
  apiRequest<{ url: string }>('/api/uploads/image', { method: 'POST', auth: true, body, timeoutMs: 60000 });

// --- favors ---
export type CreateFavorInput = {
  tier: string; price?: number; description: string; images?: string[];
  location: { lat: number; lng: number; address: string }; scheduledFor?: number; hours?: number;
};
export const createFavorApi = (input: CreateFavorInput) =>
  apiRequest<{ favor: Favor }>('/api/favors', { method: 'POST', auth: true, body: input });
export const getFavorsApi = () => apiRequest<{ favors: Favor[] }>('/api/favors', { auth: true });
// Active favors are split by role: `memberFavor` = the caller's own open/in-flight
// request; `palFavor` = a favor the caller is fulfilling. `favor` is the legacy
// single-slot field kept for older builds; new code reads the split fields.
export const getActiveFavorApi = () =>
  apiRequest<{ favor: Favor | null; memberFavor?: Favor | null; memberFavors?: Favor[]; palFavor?: Favor | null }>('/api/favors/active', { auth: true });
export const getIncomingApi = () => apiRequest<{ favors: Favor[] }>('/api/favors/incoming', { auth: true });
export const getFavorApi = (id: string) => apiRequest<{ favor: Favor }>(`/api/favors/${id}`, { auth: true });
// A pal's accept is a REQUEST at the listed price: the member must approve the
// person before assignment, so this returns the pending offer, not a favor.
export const acceptFavorApi = (id: string) =>
  apiRequest<{ offer: FavorOffer; pending: boolean }>(`/api/favors/${id}/accept`, { method: 'POST', auth: true });
export const declineFavorApi = (id: string) => apiRequest<{ ok: boolean }>(`/api/favors/${id}/decline`, { method: 'POST', auth: true });
export const abandonFavorApi = (id: string) => apiRequest<{ ok: boolean }>(`/api/favors/${id}/abandon`, { method: 'POST', auth: true });
export const assignPalApi = (id: string, palId: string) => apiRequest<{ favor: Favor }>(`/api/favors/${id}/assign`, { method: 'POST', auth: true, body: { palId } });
export const advanceFavorApi = (id: string, status: string) => apiRequest<{ favor: Favor }>(`/api/favors/${id}/advance`, { method: 'POST', auth: true, body: { status } });
export const updateFavorLocationApi = (id: string, lat: number, lng: number) => apiRequest<{ ok: boolean }>(`/api/favors/${id}/location`, { method: 'POST', auth: true, body: { lat, lng } });
// The member's device registers (token) or clears (null) the ActivityKit push
// token for its lock-screen Live Activity — the server then streams ETA/status
// frames to it via APNs while the favor is in flight.
export const registerFavorLiveActivityTokenApi = (id: string, token: string | null) =>
  apiRequest<{ ok: boolean }>(`/api/favors/${id}/live-activity`, { method: 'POST', auth: true, body: { token } });
// Finishing only marks the work done: the favor parks at 'pending_release' and
// NO money moves until the member releases the payment (releaseFavorApi).
export const finishFavorApi = (id: string) =>
  apiRequest<{ favor: Favor; awaitingRelease?: boolean }>(`/api/favors/${id}/finish`, { method: 'POST', auth: true });
// Member releases the payment on a pending_release favor — THIS is what settles
// the ledgers (charge member, credit pal). `ledgerStatus` is the settle()
// result: 'completed' = the member's money was collected and the earning is
// cashable; 'incomplete' = recorded uncollected.
export const releaseFavorApi = (id: string) =>
  apiRequest<{ favor: Favor; payout: number; ledgerStatus?: 'completed' | 'incomplete' }>(`/api/favors/${id}/release`, { method: 'POST', auth: true });
export const cancelFavorApi = (id: string) => apiRequest<{ favor: Favor; cancellation: { fee: number; refund: number } }>(`/api/favors/${id}/cancel`, { method: 'POST', auth: true });
export const rateFavorApi = (id: string, body: { rating: number; feedback: string; tip?: number }) =>
  apiRequest<{ favor: Favor }>(`/api/favors/${id}/rate`, { method: 'POST', auth: true, body });
export const rateMemberApi = (id: string, body: { rating: number; feedback: string }) =>
  apiRequest<{ ok: boolean }>(`/api/favors/${id}/rate-member`, { method: 'POST', auth: true, body });

// --- price negotiation (see server favor.routes.ts offers endpoints) ---
export const makeOfferApi = (favorId: string, price: number) =>
  apiRequest<{ offer: FavorOffer }>(`/api/favors/${favorId}/offers`, { method: 'POST', auth: true, body: { price } });
export const getFavorOffersApi = (favorId: string) =>
  apiRequest<{ offers: FavorOffer[]; favorStatus: string }>(`/api/favors/${favorId}/offers`, { auth: true });
export const counterOfferApi = (favorId: string, offerId: string, price: number) =>
  apiRequest<{ offer: FavorOffer }>(`/api/favors/${favorId}/offers/${offerId}/counter`, { method: 'POST', auth: true, body: { price } });
// `price` echoes the number the user tapped ACCEPT on — the server matches only
// if the offer still says exactly that, so a concurrent re-price can't book
// anyone at a price their screen never showed.
export const acceptOfferApi = (favorId: string, offerId: string, price: number) =>
  apiRequest<{ favor: Favor }>(`/api/favors/${favorId}/offers/${offerId}/accept`, { method: 'POST', auth: true, body: { price } });
export const declineOfferApi = (favorId: string, offerId: string) =>
  apiRequest<{ ok: boolean }>(`/api/favors/${favorId}/offers/${offerId}/decline`, { method: 'POST', auth: true });

// --- payments ---
export const getCardsApi = () => apiRequest<{ cards: PaymentCard[] }>('/api/payments/cards', { auth: true });
export const addCardApi = (card: { brand: string; last4: string; expMonth: number; expYear: number }) =>
  apiRequest<{ card: PaymentCard }>('/api/payments/cards', { method: 'POST', auth: true, body: card });
export const removeCardApi = (id: string) => apiRequest<{ ok: boolean }>(`/api/payments/cards/${id}`, { method: 'DELETE', auth: true });
export const getTransactionsApi = () => apiRequest<{ transactions: Transaction[] }>('/api/payments/transactions', { auth: true });
export const getEarningsApi = () => apiRequest<{ earnings: Transaction[] }>('/api/payments/earnings', { auth: true });

// Aggregate analytics for the Favor Pal Insights screen.
export type PalInsights = {
  earnings: { total: number; thisWeek: number; thisMonth: number; trend: { label: string; amount: number }[] };
  favors: { completed: number; thisMonth: number; cancelled: number; avgRating: number; reviews: number };
  byTier: { tier: string; amount: number; count: number }[];
  byWeekday: number[]; // index 0=Sun … 6=Sat, completed-favor counts
};
export const getInsightsApi = () => apiRequest<PalInsights>('/api/payments/insights', { auth: true });
export const cashoutApi = () => apiRequest<{ ok: boolean; amount: number; count: number }>('/api/payments/cashout', { method: 'POST', auth: true });

// Stripe (hosted-page flow — no native SDK)
export const getPaymentsConfigApi = () => apiRequest<{ stripeEnabled: boolean }>('/api/payments/config', { auth: true });
export const createSetupCheckoutApi = (successUrl: string, cancelUrl: string) =>
  apiRequest<{ url: string }>('/api/payments/checkout/setup', { method: 'POST', auth: true, body: { successUrl, cancelUrl } });
export const syncCardsApi = () => apiRequest<{ cards: PaymentCard[] }>('/api/payments/cards/sync', { method: 'POST', auth: true });
export const connectOnboardApi = (returnUrl: string, refreshUrl: string) =>
  apiRequest<{ url: string }>('/api/payments/connect/onboard', { method: 'POST', auth: true, body: { returnUrl, refreshUrl } });
export const connectStatusApi = () =>
  apiRequest<{ onboarded: boolean; payoutsEnabled: boolean; detailsSubmitted: boolean; enabled: boolean }>('/api/payments/connect/status', { auth: true });

// --- messaging ---
export const getThreadsApi = () => apiRequest<{ threads: Thread[] }>('/api/messages/threads', { auth: true });
// Returns the NEWEST page (oldest->newest for display). Pass `before` (a message
// id cursor) to page further back through older history.
export const getMessagesApi = (threadId: string, before?: string) =>
  apiRequest<{ messages: Message[] }>(
    `/api/messages/threads/${threadId}/messages${before ? `?before=${encodeURIComponent(before)}` : ''}`,
    { auth: true },
  );
export const sendMessageApi = (threadId: string, text: string) =>
  apiRequest<{ message: Message }>(`/api/messages/threads/${threadId}/messages`, { method: 'POST', auth: true, body: { text } });
export const createThreadApi = (withUserId: string) =>
  apiRequest<{ thread: Thread }>('/api/messages/threads', { method: 'POST', auth: true, body: { withUserId } });

// --- notifications ---
export const getNotificationsApi = () => apiRequest<{ notifications: AppNotification[] }>('/api/notifications', { auth: true });
export const markNotificationReadApi = (id: string) => apiRequest<{ ok: boolean }>(`/api/notifications/${id}/read`, { method: 'POST', auth: true });
export const markAllNotificationsReadApi = () => apiRequest<{ ok: boolean }>('/api/notifications/read-all', { method: 'POST', auth: true });
// Delete every notification for the caller (the "Clear all" action).
export const clearNotificationsApi = () => apiRequest<{ ok: boolean }>('/api/notifications', { method: 'DELETE', auth: true });

// --- moderation ---
export const reportUserApi = (userId: string, reason?: string) =>
  apiRequest<{ ok: boolean }>('/api/moderation/report', { method: 'POST', auth: true, body: { userId, reason } });
export const blockUserApi = (userId: string) =>
  apiRequest<{ ok: boolean }>('/api/moderation/block', { method: 'POST', auth: true, body: { userId } });
export const unblockUserApi = (userId: string) =>
  apiRequest<{ ok: boolean }>(`/api/moderation/block/${userId}`, { method: 'DELETE', auth: true });
export const getBlockedApi = () => apiRequest<{ blocked: string[] }>('/api/moderation/blocked', { auth: true });
