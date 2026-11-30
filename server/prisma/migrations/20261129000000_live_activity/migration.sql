-- Lock-screen Live Activity support: the member device's ActivityKit push
-- token for a favor in flight, plus the pinned approach distance that keeps the
-- progress bar stable across server restarts. Both additive and nullable.

-- AlterTable
ALTER TABLE "Favor" ADD COLUMN     "liveActivityToken" TEXT,
ADD COLUMN     "liveActivityStartMiles" DOUBLE PRECISION;
