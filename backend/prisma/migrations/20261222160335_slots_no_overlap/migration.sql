-- A doctor's slots may never overlap in time. The API checks first to give a friendly 409;
-- this constraint makes overlapping rows impossible even for concurrent requests.
-- Prisma can't express exclusion constraints, so this lives only in SQL.
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "slots"
  ADD CONSTRAINT "slots_no_overlap"
  EXCLUDE USING gist ("doctor_id" WITH =, tstzrange("starts_at", "ends_at") WITH &&);
