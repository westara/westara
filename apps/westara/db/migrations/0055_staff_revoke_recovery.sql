ALTER TABLE "staff_roles" ADD COLUMN IF NOT EXISTS "revoked_at" timestamp with time zone;

CREATE TABLE IF NOT EXISTS "staff_mfa_recovery_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"code_hash" text NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE "staff_mfa_recovery_codes" ADD CONSTRAINT "staff_mfa_recovery_codes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;

CREATE INDEX IF NOT EXISTS "staff_mfa_recovery_codes_user_id_idx" ON "staff_mfa_recovery_codes" USING btree ("user_id");