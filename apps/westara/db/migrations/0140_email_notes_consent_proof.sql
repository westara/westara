-- Product-notes consent proof (L-34). Nullable so existing rows stay valid.
-- Does not change RLS policies.

ALTER TABLE "email_consent"
  ADD COLUMN IF NOT EXISTS "checkbox_text" text,
  ADD COLUMN IF NOT EXISTS "confirm_method" text,
  ADD COLUMN IF NOT EXISTS "policy_version" text;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'email_consent_confirm_method_check'
  ) THEN
    ALTER TABLE "email_consent"
      ADD CONSTRAINT "email_consent_confirm_method_check"
      CHECK (
        "confirm_method" IS NULL
        OR "confirm_method" IN (
          'in_app_verified',
          'account_verification',
          'doi_mail'
        )
      );
  END IF;
END $$;
--> statement-breakpoint
-- True only after verifyEmailToken consumes a real link.
-- markEmailVerified (requiresVerification = false) leaves this null.
ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "email_verified_by_link" boolean;
