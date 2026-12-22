DO $$ BEGIN
  CREATE TYPE "account_attribution" AS ENUM ('unassigned', 'mine', 'joint', 'partner');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN IF NOT EXISTS "attribution" "account_attribution" DEFAULT 'unassigned' NOT NULL;