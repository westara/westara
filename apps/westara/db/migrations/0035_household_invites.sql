ALTER TABLE "household_members" ADD COLUMN IF NOT EXISTS "joined_at" timestamptz DEFAULT now() NOT NULL;--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "household_invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"email" text NOT NULL,
	"role" text DEFAULT 'member' NOT NULL,
	"token_hash" text NOT NULL,
	"invited_by" uuid NOT NULL,
	"expires_at" timestamptz NOT NULL,
	"accepted_at" timestamptz,
	"revoked_at" timestamptz,
	"created_at" timestamptz DEFAULT now() NOT NULL
);--> statement-breakpoint

ALTER TABLE "household_invites" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "household_invites" FORCE ROW LEVEL SECURITY;--> statement-breakpoint

ALTER TABLE "household_invites" ADD CONSTRAINT "household_invites_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_invites" ADD CONSTRAINT "household_invites_invited_by_profiles_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "household_invites_household_pending_idx" ON "household_invites" ("household_id") WHERE "accepted_at" IS NULL AND "revoked_at" IS NULL;--> statement-breakpoint

DROP POLICY IF EXISTS "crud-public-policy-select" ON "households";--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-insert" ON "households";--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-update" ON "households";--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "households";--> statement-breakpoint

CREATE POLICY "crud-public-policy-select" ON "households" AS PERMISSIVE FOR SELECT TO public USING (
  "households"."owner_id" = (select auth.uid())
  OR "households"."id" IN (
    SELECT household_id FROM household_members WHERE user_id = (select auth.uid())
  )
);--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "households" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("households"."owner_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "households" AS PERMISSIVE FOR UPDATE TO public USING ("households"."owner_id" = (select auth.uid())) WITH CHECK ("households"."owner_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "households" AS PERMISSIVE FOR DELETE TO public USING ("households"."owner_id" = (select auth.uid()));--> statement-breakpoint

DROP POLICY IF EXISTS "crud-public-policy-select" ON "household_members";--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-insert" ON "household_members";--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-update" ON "household_members";--> statement-breakpoint
DROP POLICY IF EXISTS "crud-public-policy-delete" ON "household_members";--> statement-breakpoint

CREATE POLICY "crud-public-policy-select" ON "household_members" AS PERMISSIVE FOR SELECT TO public USING (
  "household_members"."household_id" IN (
    SELECT id FROM households WHERE owner_id = (select auth.uid())
    UNION
    SELECT household_id FROM household_members WHERE user_id = (select auth.uid())
  )
);--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "household_members" AS PERMISSIVE FOR INSERT TO public WITH CHECK (
  "household_members"."user_id" = (select auth.uid())
  OR "household_members"."household_id" IN (
    SELECT id FROM households WHERE owner_id = (select auth.uid())
    UNION
    SELECT household_id FROM household_members
    WHERE user_id = (select auth.uid()) AND role IN ('owner', 'admin')
  )
);--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "household_members" AS PERMISSIVE FOR UPDATE TO public USING (
  "household_members"."household_id" IN (
    SELECT id FROM households WHERE owner_id = (select auth.uid())
    UNION
    SELECT household_id FROM household_members
    WHERE user_id = (select auth.uid()) AND role IN ('owner', 'admin')
  )
) WITH CHECK (
  "household_members"."household_id" IN (
    SELECT id FROM households WHERE owner_id = (select auth.uid())
    UNION
    SELECT household_id FROM household_members
    WHERE user_id = (select auth.uid()) AND role IN ('owner', 'admin')
  )
);--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "household_members" AS PERMISSIVE FOR DELETE TO public USING (
  "household_members"."user_id" = (select auth.uid())
  OR "household_members"."household_id" IN (
    SELECT id FROM households WHERE owner_id = (select auth.uid())
    UNION
    SELECT household_id FROM household_members
    WHERE user_id = (select auth.uid()) AND role IN ('owner', 'admin')
  )
);--> statement-breakpoint

CREATE POLICY "crud-public-policy-select" ON "household_invites" AS PERMISSIVE FOR SELECT TO public USING (
  "household_invites"."household_id" IN (
    SELECT id FROM households WHERE owner_id = (select auth.uid())
    UNION
    SELECT household_id FROM household_members
    WHERE user_id = (select auth.uid()) AND role IN ('owner', 'admin')
  )
);--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "household_invites" AS PERMISSIVE FOR INSERT TO public WITH CHECK (
  "household_invites"."household_id" IN (
    SELECT id FROM households WHERE owner_id = (select auth.uid())
    UNION
    SELECT household_id FROM household_members
    WHERE user_id = (select auth.uid()) AND role IN ('owner', 'admin')
  )
);--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "household_invites" AS PERMISSIVE FOR UPDATE TO public USING (
  "household_invites"."household_id" IN (
    SELECT id FROM households WHERE owner_id = (select auth.uid())
    UNION
    SELECT household_id FROM household_members
    WHERE user_id = (select auth.uid()) AND role IN ('owner', 'admin')
  )
) WITH CHECK (
  "household_invites"."household_id" IN (
    SELECT id FROM households WHERE owner_id = (select auth.uid())
    UNION
    SELECT household_id FROM household_members
    WHERE user_id = (select auth.uid()) AND role IN ('owner', 'admin')
  )
);--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "household_invites" AS PERMISSIVE FOR DELETE TO public USING (
  "household_invites"."household_id" IN (
    SELECT id FROM households WHERE owner_id = (select auth.uid())
    UNION
    SELECT household_id FROM household_members
    WHERE user_id = (select auth.uid()) AND role IN ('owner', 'admin')
  )
);