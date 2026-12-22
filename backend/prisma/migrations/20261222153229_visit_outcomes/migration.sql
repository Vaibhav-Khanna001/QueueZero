-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AppointmentStatus" ADD VALUE 'COMPLETED';
ALTER TYPE "AppointmentStatus" ADD VALUE 'NO_SHOW';

-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "notes" TEXT,
ADD COLUMN     "outcome_at" TIMESTAMPTZ(3);

-- One live (not cancelled) appointment per slot: completed and no-show visits keep their slot.
DROP INDEX "appointments_one_confirmed_per_slot";
CREATE UNIQUE INDEX "appointments_one_live_per_slot"
  ON "appointments" ("slot_id") WHERE "status" <> 'CANCELLED';
