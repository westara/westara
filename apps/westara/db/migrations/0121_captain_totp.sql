-- Captain authenticator 2FA (TOTP). Auth-layer secrets — no RLS (same as users).
-- Staff MFA stays on staff_mfa. Recovery consume does not disable TOTP.

CREATE TABLE IF NOT EXISTS "captain_totp" (
  "user_id" uuid PRIMARY KEY NOT NULL,
  "secret_enc" text NOT NULL,
  "enabled_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE "captain_totp" ADD CONSTRAINT "captain_totp_user_id_users_id_fk"
  FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;

CREATE TABLE IF NOT EXISTS "captain_totp_recovery_codes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "code_hash" text NOT NULL,
  "used_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE "captain_totp_recovery_codes" ADD CONSTRAINT "captain_totp_recovery_codes_user_id_users_id_fk"
  FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;

CREATE INDEX IF NOT EXISTS "captain_totp_recovery_codes_user_id_idx"
  ON "captain_totp_recovery_codes" USING btree ("user_id");
