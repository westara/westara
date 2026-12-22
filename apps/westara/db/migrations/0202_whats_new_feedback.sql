-- What's new: one dismiss per captain per release, one vote per bullet.
-- A second vote updates the same row. Comment text is captain data.
-- Do not log comment text.

CREATE TABLE IF NOT EXISTS "whats_new_dismissals" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "release_id" text NOT NULL,
  "dismissed_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "whats_new_dismissals_release_id_check" CHECK (
    char_length("release_id") BETWEEN 1 AND 128
    AND "release_id" ~ '^[a-z0-9][a-z0-9-]{0,127}$'
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS "whats_new_dismissals_user_release_uidx"
  ON "whats_new_dismissals" ("user_id", "release_id");

CREATE TABLE IF NOT EXISTS "whats_new_votes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "release_id" text NOT NULL,
  "update_id" text NOT NULL,
  "value" text NOT NULL,
  "comment" text,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "whats_new_votes_value_check" CHECK ("value" IN ('up', 'down')),
  CONSTRAINT "whats_new_votes_release_id_check" CHECK (
    char_length("release_id") BETWEEN 1 AND 128
    AND "release_id" ~ '^[a-z0-9][a-z0-9-]{0,127}$'
  ),
  CONSTRAINT "whats_new_votes_update_id_check" CHECK (
    "update_id" ~ '^(neu|verbessert|behoben):[0-9]{1,4}$'
  ),
  CONSTRAINT "whats_new_votes_comment_check" CHECK (
    "comment" IS NULL
    OR (
      char_length("comment") BETWEEN 1 AND 500
      AND "comment" = btrim("comment")
    )
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS "whats_new_votes_user_release_update_uidx"
  ON "whats_new_votes" ("user_id", "release_id", "update_id");

ALTER TABLE "whats_new_dismissals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "whats_new_dismissals" FORCE ROW LEVEL SECURITY;
ALTER TABLE "whats_new_votes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "whats_new_votes" FORCE ROW LEVEL SECURITY;

CREATE POLICY "whats_new_dismissals_select" ON "whats_new_dismissals"
  FOR SELECT TO public
  USING ("user_id" = (SELECT captain.uid()));

CREATE POLICY "whats_new_dismissals_insert" ON "whats_new_dismissals"
  FOR INSERT TO public
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "whats_new_dismissals_update" ON "whats_new_dismissals"
  FOR UPDATE TO public
  USING ("user_id" = (SELECT captain.uid()))
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "whats_new_dismissals_delete" ON "whats_new_dismissals"
  FOR DELETE TO public
  USING ("user_id" = (SELECT captain.uid()));

CREATE POLICY "whats_new_votes_select" ON "whats_new_votes"
  FOR SELECT TO public
  USING ("user_id" = (SELECT captain.uid()));

CREATE POLICY "whats_new_votes_insert" ON "whats_new_votes"
  FOR INSERT TO public
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "whats_new_votes_update" ON "whats_new_votes"
  FOR UPDATE TO public
  USING ("user_id" = (SELECT captain.uid()))
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "whats_new_votes_delete" ON "whats_new_votes"
  FOR DELETE TO public
  USING ("user_id" = (SELECT captain.uid()));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "whats_new_dismissals" TO captain_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "whats_new_votes" TO captain_app;
  END IF;
END $$;
