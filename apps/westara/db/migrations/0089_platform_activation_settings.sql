-- Platform Getting started chrome window (Marketing Ops).
-- Days after first product entry to keep header setup beacon even if checklist is done.
-- Owner connection only (withOwnerDb). No secrets.

CREATE TABLE IF NOT EXISTS "platform_activation_settings" (
  "id" text PRIMARY KEY DEFAULT 'default',
  "getting_started_chrome_days" integer NOT NULL DEFAULT 100,
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_by" uuid REFERENCES "users"("id") ON DELETE SET NULL
);

INSERT INTO "platform_activation_settings" ("id", "getting_started_chrome_days")
VALUES ('default', 100)
ON CONFLICT ("id") DO NOTHING;
