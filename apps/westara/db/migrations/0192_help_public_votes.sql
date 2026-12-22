-- Public help-page yes/no votes. Service/owner connection only.
-- No captain_app access: these rows are not tenant data.

CREATE TABLE "help_public_votes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" text NOT NULL,
	"value" text NOT NULL,
	"voter_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "help_public_votes_item_check" CHECK (char_length("item_id") BETWEEN 1 AND 128 AND "item_id" ~ '^[a-z0-9][a-z0-9._-]*$'),
	CONSTRAINT "help_public_votes_value_check" CHECK ("value" IN ('yes', 'no')),
	CONSTRAINT "help_public_votes_voter_hash_check" CHECK (char_length("voter_hash") = 64)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "help_public_votes_voter_item_uidx" ON "help_public_votes" USING btree ("voter_hash","item_id");
--> statement-breakpoint
CREATE INDEX "help_public_votes_item_value_idx" ON "help_public_votes" USING btree ("item_id","value");
--> statement-breakpoint
ALTER TABLE "help_public_votes" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "help_public_votes" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    REVOKE ALL ON TABLE "help_public_votes" FROM captain_app;
  END IF;
END $$;
