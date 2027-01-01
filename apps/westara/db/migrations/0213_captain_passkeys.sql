-- Passkeys for captain sign-in. Auth-layer, no RLS (same as users and
-- captain_totp): read and written by the service connection only.
-- Public keys and labels, no secret. Challenges live in verification_tokens.

CREATE TABLE IF NOT EXISTS "captain_passkeys" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "credential_id" text NOT NULL,
  "public_key" text NOT NULL,
  "counter" bigint DEFAULT 0 NOT NULL,
  "transports" text[] DEFAULT '{}'::text[] NOT NULL,
  "name" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "last_used_at" timestamp with time zone,
  CONSTRAINT "captain_passkeys_credential_id_unique" UNIQUE ("credential_id"),
  CONSTRAINT "captain_passkeys_name_check" CHECK (char_length("name") BETWEEN 1 AND 60),
  CONSTRAINT "captain_passkeys_counter_check" CHECK ("counter" >= 0)
);

ALTER TABLE "captain_passkeys" ADD CONSTRAINT "captain_passkeys_user_id_users_id_fk"
  FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;

CREATE INDEX IF NOT EXISTS "captain_passkeys_user_id_idx"
  ON "captain_passkeys" USING btree ("user_id");

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    REVOKE ALL ON TABLE "captain_passkeys" FROM captain_app;
  END IF;
END $$;
