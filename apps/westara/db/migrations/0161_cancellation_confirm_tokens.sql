-- Single-use confirm tokens for §312k. Service/owner connection only.
-- The link is mailed to the stored account email. Only the hash is stored.

CREATE TABLE IF NOT EXISTS "cancellation_confirm_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cancellation_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cancellation_confirm_tokens_hash_check" CHECK (char_length("token_hash") = 64)
);
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'cancellation_confirm_tokens_cancellation_id_fk'
  ) THEN
    ALTER TABLE "cancellation_confirm_tokens"
      ADD CONSTRAINT "cancellation_confirm_tokens_cancellation_id_fk"
      FOREIGN KEY ("cancellation_id")
      REFERENCES "public"."contract_cancellations"("id")
      ON DELETE cascade ON UPDATE no action;
  END IF;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "cancellation_confirm_tokens_hash_uidx"
  ON "cancellation_confirm_tokens" ("token_hash");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "cancellation_confirm_tokens_cancellation_idx"
  ON "cancellation_confirm_tokens" ("cancellation_id");
--> statement-breakpoint
ALTER TABLE "cancellation_confirm_tokens" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "cancellation_confirm_tokens" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    REVOKE ALL ON TABLE "cancellation_confirm_tokens" FROM captain_app;
  END IF;
END $$;
