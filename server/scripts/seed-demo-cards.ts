// One-off, ADDITIVE: give the demo member accounts the saved test card the App
// Review notes promise ("the demo member has a saved test card"). Mock rows —
// Stripe is in mock mode, so brand/last4 are display-only. Idempotent: skips
// any account that already has a card. Then prints a review-readiness summary.
// Run: npx tsx scripts/seed-demo-cards.ts
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const CARD_HOLDERS = ['alex@example.com', 'reviewer@myfavor.app'];

async function main() {
  for (const email of CARD_HOLDERS) {
    const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (!user) { console.log(`  MISSING user ${email}`); continue; }
    const existing = await prisma.paymentMethod.count({ where: { userId: user.id } });
    if (existing > 0) { console.log(`  ${email}: already has ${existing} card(s)`); continue; }
    await prisma.paymentMethod.create({
      data: { userId: user.id, brand: 'visa', last4: '4242', expMonth: 12, expYear: 2030, isDefault: true },
    });
    console.log(`  ${email}: added visa •••• 4242`);
  }

  // Review-readiness summary.
  const demo = await prisma.user.findMany({
    where: { email: { in: [...CARD_HOLDERS, 'jordan@example.com', 'sam@example.com'] } },
    select: { email: true, verified: true, palVerified: true, palHomeLat: true, suspended: true },
  });
  for (const u of demo) {
    console.log(`  ${u.email} verified=${u.verified} palVerified=${u.palVerified} palHome=${u.palHomeLat != null} suspended=${u.suspended}`);
  }
  const open = await prisma.favor.findMany({
    where: { status: 'requested', palId: null },
    select: { description: true, price: true, member: { select: { email: true } } },
  });
  console.log(`OPEN BOARD (${open.length}):`);
  for (const f of open) console.log(`  $${f.price} "${f.description.slice(0, 50)}" by ${f.member.email}`);
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
