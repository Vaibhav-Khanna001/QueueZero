-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "rating" INTEGER,
ADD COLUMN     "review" TEXT,
ADD COLUMN     "reviewed_at" TIMESTAMPTZ(3);

-- Ratings are 1 to 5 stars, enforced by the database too.
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_rating_range" CHECK ("rating" BETWEEN 1 AND 5);
