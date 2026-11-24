import type { User, Favor, FavorOffer, Transaction, Notification, Thread, Message, PaymentMethod } from '@prisma/client';

// Presenters map DB rows to API responses. They are the single place that
// decides what leaves the server — most importantly they DROP passwordHash and
// other internal fields so secrets can never be serialized to a client by
// accident.

export function publicUser(u: User) {
  return {
    id: u.id,
    firstName: u.firstName,
    lastName: u.lastName,
    email: u.email,
    phone: u.phone,
    avatar: u.avatar ?? undefined,
    bio: u.bio ?? undefined,
    city: u.city ?? undefined,
    state: u.state ?? undefined,
    zip: u.zip ?? undefined,
    homeAddress: u.homeAddress ?? undefined,
    instagram: u.instagram || undefined,
    tiktok: u.tiktok || undefined,
    twitter: u.twitter || undefined,
    socialLink: u.socialLink || undefined,
    role: u.role,
    status: u.status,
    palVerified: u.palVerified,
    palVetStatus: u.palVetStatus,
    suspended: u.suspended,
    rating: u.rating,
    memberRating: u.memberRating,
    totalFavors: u.totalFavors,
    yearsActive: u.yearsActive,
    reliability: u.reliability,
    positiveReviews: u.positiveReviews,
    // Pal discovery preferences — OWN-PROFILE ONLY. publicUser carries the
    // caller's email/phone/homeAddress already, so it is never used to present
    // another user; the pal's home anchor rides here the same way. publicPal /
    // publicFavorOpen (member-facing) must NOT expose another pal's home.
    palRadiusMiles: u.palRadiusMiles,
    palHomeLat: u.palHomeLat ?? undefined,
    palHomeLng: u.palHomeLng ?? undefined,
    palHomeAddress: u.palHomeAddress ?? undefined,
    notifyFavors: u.notifyFavors,
    palAgreementAt: u.palAgreementAt ? u.palAgreementAt.getTime() : undefined,
    palAgreementVersion: u.palAgreementVersion ?? undefined,
  };
}

// A pal viewed by a member — same as publicUser but without contact details
// the member shouldn't see until matched. Kept conservative.
export function publicPal(u: User) {
  return {
    id: u.id,
    firstName: u.firstName,
    lastName: u.lastName,
    avatar: u.avatar ?? undefined,
    bio: u.bio ?? undefined,
    city: u.city ?? undefined,
    state: u.state ?? undefined,
    // Opt-in social links so a member can get a feel for who the pal is.
    instagram: u.instagram || undefined,
    tiktok: u.tiktok || undefined,
    twitter: u.twitter || undefined,
    socialLink: u.socialLink || undefined,
    role: u.role,
    status: u.status,
    rating: u.rating,
    totalFavors: u.totalFavors,
    yearsActive: u.yearsActive,
    reliability: u.reliability,
    positiveReviews: u.positiveReviews,
  };
}

function parseImages(raw: string): string[] {
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

// A price offer on an open favor. The pal relation is included on member-facing
// reads so the member can judge who is offering; the pal's own reads carry the
// same shape (their own public info — nothing sensitive).
export function publicOffer(o: FavorOffer & { pal?: User | null }) {
  return {
    id: o.id,
    favorId: o.favorId,
    palId: o.palId,
    price: o.price,
    lastBy: o.lastBy,
    status: o.status,
    updatedAt: o.updatedAt.getTime(),
    pal: o.pal
      ? {
          id: o.pal.id,
          firstName: o.pal.firstName,
          lastName: o.pal.lastName,
          avatar: o.pal.avatar ?? undefined,
          rating: o.pal.rating,
          totalFavors: o.pal.totalFavors,
        }
      : undefined,
  };
}

// Accepts an optionally-included `member` relation; when present (participant-
// facing queries) the assigned pal sees the member's first name. The open feed
// (publicFavorOpen) never includes the relation, so it stays anonymous.
// An optionally-included `offers` relation (pending price offers, with pal info)
// rides along on participant-facing reads so the requester sees negotiation
// state through the same 4s active-favor poll that drives everything else.
// Statuses during which the two matched parties may see each other's phone
// number — never before a pal commits, never after the favor ends. A favor
// awaiting the member's payment release ('pending_release') still keeps the two
// parties engaged, so contact stays open until the release completes it.
const CONTACT_STATUSES = ['matched', 'enroute', 'arrived', 'in_progress', 'pending_release'];
// Statuses during which the pal's live GPS may ride a favor read — strictly the
// moving window. The work is done during pending_release, so the pal's last fix
// must not keep streaming to the member while they decide to release.
const LIVE_LOCATION_STATUSES = ['matched', 'enroute', 'arrived', 'in_progress'];

export function publicFavor(
  f: Favor & {
    member?: { firstName: string; phone?: string; memberRating?: number } | null;
    pal?: { phone: string } | null;
    offers?: (FavorOffer & { pal?: User | null })[];
  },
) {
  const inContact = CONTACT_STATUSES.includes(f.status);
  return {
    id: f.id,
    memberId: f.memberId,
    memberName: f.member?.firstName ?? undefined,
    // Aggregate of pal->member reviews; rides any read that includes the member
    // relation (incl. the open feed) so pals can judge the requester.
    memberRating: f.member?.memberRating ?? undefined,
    // Real phone numbers, participant-facing only (the relations are only ever
    // loaded on participant queries) and only while the favor is in flight.
    memberPhone: inContact ? f.member?.phone ?? undefined : undefined,
    palPhone: inContact ? f.pal?.phone ?? undefined : undefined,
    palId: f.palId ?? undefined,
    tier: f.tier,
    price: f.price,
    description: f.description,
    images: parseImages(f.images),
    location: { lat: f.locationLat, lng: f.locationLng, address: f.locationAddress },
    // Live pal position — emitted only while a pal is assigned AND the favor is
    // in flight, so a (former) pal's real-time location is never exposed on the
    // open feed / to strangers, and never outlives the active window.
    palLocation:
      f.palId != null && LIVE_LOCATION_STATUSES.includes(f.status) && f.palLat != null && f.palLng != null
        ? { lat: f.palLat, lng: f.palLng, at: f.palLocationAt ? f.palLocationAt.getTime() : undefined }
        : undefined,
    status: f.status,
    createdAt: f.createdAt.getTime(),
    scheduledFor: f.scheduledFor ? f.scheduledFor.getTime() : undefined,
    hours: f.hours ?? undefined,
    serviceFee: f.serviceFee,
    transactionFee: f.transactionFee,
    total: f.total,
    tip: f.tip ?? undefined,
    rating: f.rating ?? undefined,
    feedback: f.feedback ?? undefined,
    etaWindow: f.etaWindow ?? undefined,
    offers: f.offers ? f.offers.map(publicOffer) : undefined,
  };
}

// A favor as shown in the OPEN feed to not-yet-matched pals. Location is
// deliberately coarsened (rounded coordinates + area only, no street line) so
// browsing the feed can't harvest members' exact home addresses / GPS. The
// assigned pal gets full precision via GET /favors/:id after matching.
export function publicFavorOpen(f: Favor) {
  const full = publicFavor(f);
  const parts = f.locationAddress.split(',').map((s) => s.trim()).filter(Boolean);
  const area = parts.length > 1 ? parts.slice(1).join(', ') : 'Approximate area';
  return {
    ...full,
    // Negotiation state is participant-private — never on the open feed.
    offers: undefined,
    location: {
      // ~2 decimal places ≈ 1.1km of fuzzing — enough to gauge distance, not to locate a home.
      lat: Math.round(f.locationLat * 100) / 100,
      lng: Math.round(f.locationLng * 100) / 100,
      address: area,
    },
  };
}

export function publicTransaction(t: Transaction) {
  return {
    id: t.id,
    favorId: t.favorId,
    title: t.title,
    amount: t.amount,
    status: t.status,
    date: t.date.getTime(),
    kind: t.kind,
  };
}

export function publicNotification(n: Notification) {
  return {
    id: n.id,
    type: n.type,
    title: n.title,
    body: n.body,
    // The favor/thread this notification is about, so an in-app list tap can
    // deep-link the same way a push tap does.
    favorId: n.favorId ?? undefined,
    threadId: n.threadId ?? undefined,
    date: n.createdAt.getTime(),
    read: n.read,
  };
}

export function publicCard(c: PaymentMethod) {
  return {
    id: c.id,
    brand: c.brand,
    last4: c.last4,
    expMonth: c.expMonth,
    expYear: c.expYear,
    isDefault: c.isDefault,
  };
}

// A thread presented from the perspective of `viewerId`: shows the *other*
// participant and that viewer's unread count.
export function publicThread(
  t: Thread & { userA: User; userB: User },
  viewerId: string,
) {
  const other = t.userAId === viewerId ? t.userB : t.userA;
  const unread = t.userAId === viewerId ? t.unreadForA : t.unreadForB;
  return {
    id: t.id,
    withUser: { id: other.id, name: `${other.firstName} ${other.lastName}`.trim(), avatar: other.avatar ?? undefined },
    lastMessage: t.lastMessage,
    unread,
    updatedAt: t.updatedAt.getTime(),
  };
}

export function publicMessage(m: Message, viewerId: string) {
  return {
    id: m.id,
    threadId: m.threadId,
    fromMe: m.senderId === viewerId,
    text: m.text,
    createdAt: m.createdAt.getTime(),
  };
}
