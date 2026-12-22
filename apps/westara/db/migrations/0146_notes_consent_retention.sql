-- Keep notes consent proof after the profile is deleted.
-- user_id becomes nullable and ON DELETE SET NULL. retention_user_id keeps
-- the old id with no foreign key. ended_at is the withdrawal or deletion
-- instant the 3-year year-end clock uses. Subscribed rows are not ended here
-- until the profile itself goes away.
-- Notes-consent audit rows lose their user link in the same trigger so the
-- profile delete is not blocked, and so the purge can still find them.
-- Idempotent. Does not drop ip_hash or user_agent.

ALTER TABLE "email_consent"
  ADD COLUMN IF NOT EXISTS "ended_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "email_consent"
  ADD COLUMN IF NOT EXISTS "retention_user_id" uuid;
--> statement-breakpoint
ALTER TABLE "email_consent"
  ALTER COLUMN "user_id" DROP NOT NULL;
--> statement-breakpoint
UPDATE "email_consent"
SET "ended_at" = "withdrawn_at"
WHERE "status" = 'withdrawn'
  AND "ended_at" IS NULL
  AND "withdrawn_at" IS NOT NULL;
--> statement-breakpoint
DO $$
DECLARE
  fk_name text;
  fk_def text;
BEGIN
  SELECT c.conname, pg_get_constraintdef(c.oid)
    INTO fk_name, fk_def
  FROM pg_constraint c
  JOIN pg_class t ON t.oid = c.conrelid
  JOIN pg_namespace n ON n.oid = t.relnamespace
  WHERE n.nspname = 'public'
    AND t.relname = 'email_consent'
    AND c.contype = 'f'
    AND pg_get_constraintdef(c.oid) ILIKE '%REFERENCES profiles%'
    AND pg_get_constraintdef(c.oid) ILIKE '%user_id%'
  ORDER BY c.conname
  LIMIT 1;

  IF fk_name IS NULL THEN
    ALTER TABLE "email_consent"
      ADD CONSTRAINT "email_consent_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "profiles"("id") ON DELETE SET NULL;
  ELSIF fk_def NOT ILIKE '%ON DELETE SET NULL%' THEN
    EXECUTE format('ALTER TABLE "email_consent" DROP CONSTRAINT %I', fk_name);
    ALTER TABLE "email_consent"
      ADD CONSTRAINT "email_consent_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "profiles"("id") ON DELETE SET NULL;
  END IF;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION email_consent_retain_on_profile_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE email_consent
  SET
    retention_user_id = COALESCE(retention_user_id, user_id),
    ended_at = COALESCE(ended_at, withdrawn_at, now()),
    withdrawn_at = CASE
      WHEN status IN ('confirmed', 'pending') THEN COALESCE(withdrawn_at, now())
      ELSE withdrawn_at
    END,
    status = CASE
      WHEN status IN ('confirmed', 'pending') THEN 'withdrawn'
      ELSE status
    END,
    updated_at = now()
  WHERE user_id = OLD.id;

  UPDATE audit_log
  SET user_id = NULL
  WHERE user_id = OLD.id
    AND action IN (
      'comms.email_consent',
      'comms.email_confirm',
      'comms.email_withdraw',
      'comms.email_prompt_dismiss'
    );

  RETURN OLD;
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS email_consent_retain_on_profile_delete ON profiles;
--> statement-breakpoint
CREATE TRIGGER email_consent_retain_on_profile_delete
  BEFORE DELETE ON profiles
  FOR EACH ROW
  EXECUTE FUNCTION email_consent_retain_on_profile_delete();
