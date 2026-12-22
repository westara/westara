CREATE TABLE IF NOT EXISTS "ai_insights_cache" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "scope" text NOT NULL,
  "year" integer NOT NULL,
  "month" integer NOT NULL,
  "data_fingerprint" text NOT NULL,
  "result" jsonb NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "ai_insights_cache_user_scope_period" UNIQUE ("user_id", "scope", "year", "month")
);

ALTER TABLE "ai_insights_cache" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ai_insights_cache_select" ON "ai_insights_cache"
  FOR SELECT TO public
  USING ("user_id" = (SELECT captain.uid()));

CREATE POLICY "ai_insights_cache_insert" ON "ai_insights_cache"
  FOR INSERT TO public
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "ai_insights_cache_update" ON "ai_insights_cache"
  FOR UPDATE TO public
  USING ("user_id" = (SELECT captain.uid()))
  WITH CHECK ("user_id" = (SELECT captain.uid()));

CREATE POLICY "ai_insights_cache_delete" ON "ai_insights_cache"
  FOR DELETE TO public
  USING ("user_id" = (SELECT captain.uid()));

ALTER TABLE "ai_conversations" ADD COLUMN IF NOT EXISTS "system_context" text;
ALTER TABLE "ai_conversations" ADD COLUMN IF NOT EXISTS "context_fingerprint" text;
ALTER TABLE "ai_conversations" ADD COLUMN IF NOT EXISTS "context_mode" text;
ALTER TABLE "ai_conversations" ADD COLUMN IF NOT EXISTS "context_year" integer;
ALTER TABLE "ai_conversations" ADD COLUMN IF NOT EXISTS "context_month" integer;