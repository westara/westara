-- Platform AI model routing (Ops-configurable, future-proof for new xAI models).
-- Owner connection only (withOwnerDb). No secrets — model ids + aliases only.

CREATE TABLE IF NOT EXISTS "platform_ai_settings" (
  "id" text PRIMARY KEY DEFAULT 'default',
  "routing" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_by" uuid REFERENCES "users"("id") ON DELETE SET NULL
);

INSERT INTO "platform_ai_settings" ("id")
VALUES ('default')
ON CONFLICT ("id") DO NOTHING;
