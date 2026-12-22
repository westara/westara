-- Demo tenants are a dedicated class. The flag is set only when the demo seed
-- inserts a household. Existing households stay false. There is no backfill.

ALTER TABLE "households"
  ADD COLUMN IF NOT EXISTS "is_demo" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "demo_reset_at" timestamp with time zone;
