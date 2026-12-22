-- First successful SaaS card payment. Nullable on purpose: existing rows
-- stay unknown. The invoice.paid webhook fills a NULL once, only for the
-- subscription's first paid invoice, and never overwrites it.
-- Do not backfill from a later timestamp.
ALTER TABLE "household_billing"
  ADD COLUMN IF NOT EXISTS "first_paid_at" timestamp with time zone;
--> statement-breakpoint
-- Same instant on the immutable snapshot taken before household delete.
ALTER TABLE "household_billing_archive"
  ADD COLUMN IF NOT EXISTS "first_paid_at" timestamp with time zone;
