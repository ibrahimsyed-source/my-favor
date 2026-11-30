// One-off, CLEANUP ONLY (2026-11-29, pre-review): remove the three items a
// reviewer could trip over, nothing else. (1)+(2) two junk favors sitting OPEN
// on the public board — one contains a slur, one is keyboard mash; both
// 'requested' with no pal, so no transactions exist and offers/events/declines
// cascade. (3) the stale unverified "Otp Test" account from the 2026-10-13
// email debugging session. Real testers' accounts and their private favor
// histories are deliberately untouched.
// Run: npx tsx scripts/purge-junk-20261129.ts
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const JUNK_OPEN_FAVORS = [
  '1bfb8ed2-923e-49a1-8c32-5217a47809d8', // slur description, requested, paulsiu1232
  '97059702-a35b-45ed-93cb-6cf3c9f696bb', // "Fjgjghjfjhh", requested, nikoscattino71
];
const OTP_TEST_USER = '0402234e-a816-436a-ad78-e0e40b0198df'; // ibrahimsyedm@icloud.com "Otp Test"

async function main() {
  // Guard: only delete the favors if they are still open junk (no pal, requested).
  const favors = await prisma.favor.deleteMany({
    where: { id: { in: JUNK_OPEN_FAVORS }, status: 'requested', palId: null },
  });
  console.log(`deleted ${favors.count}/2 junk open favors`);

  const user = await prisma.user.deleteMany({
    where: { id: OTP_TEST_USER, email: 'ibrahimsyedm@icloud.com' },
  });
  console.log(`deleted ${user.count}/1 Otp Test account`);

  const [users, open] = await Promise.all([
    prisma.user.count(),
    prisma.favor.count({ where: { status: 'requested' } }),
  ]);
  console.log(`final: users=${users}, open favors on the board=${open}`);
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
