-- Help & Learn guide usefulness votes (Ja / Eher nicht).
-- One vote per captain per FAQ item_id; re-vote updates value.
-- Separate from free-text user_feedback inbox.

CREATE TABLE IF NOT EXISTS "help_article_votes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "item_id" text NOT NULL,
  "value" text NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "help_article_votes_value_check"
    CHECK ("value" IN ('yes', 'no')),
  CONSTRAINT "help_article_votes_item_id_check"
    CHECK (
      char_length(trim("item_id")) > 0
      AND char_length("item_id") <= 128
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS "help_article_votes_user_item_uidx"
  ON "help_article_votes" ("user_id", "item_id");

CREATE INDEX IF NOT EXISTS "help_article_votes_item_value_idx"
  ON "help_article_votes" ("item_id", "value");

ALTER TABLE "help_article_votes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "help_article_votes" FORCE ROW LEVEL SECURITY;

CREATE POLICY "help_article_votes_select" ON "help_article_votes"
  FOR SELECT TO public
  USING ("user_id" = (SELECT captain.uid()));

CREATE POLICY "help_article_votes_insert" ON "help_article_votes"
  FOR INSERT TO public
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "help_article_votes_update" ON "help_article_votes"
  FOR UPDATE TO public
  USING ("user_id" = (SELECT captain.uid()))
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "help_article_votes_delete" ON "help_article_votes"
  FOR DELETE TO public
  USING ("user_id" = (SELECT captain.uid()));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "help_article_votes" TO captain_app;
  END IF;
END $$;
