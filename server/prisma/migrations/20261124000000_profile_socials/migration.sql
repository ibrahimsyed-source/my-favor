-- Optional social links on every user's profile (handle or URL). All additive
-- and nullable — existing rows stay null (no social links until the user adds
-- them).

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "instagram" TEXT,
ADD COLUMN     "tiktok" TEXT,
ADD COLUMN     "twitter" TEXT,
ADD COLUMN     "socialLink" TEXT;
