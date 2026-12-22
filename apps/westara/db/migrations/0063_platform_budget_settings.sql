CREATE TABLE IF NOT EXISTS "platform_budget_settings" (
  "id" text PRIMARY KEY DEFAULT 'default',
  "category_overrides" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_by" uuid REFERENCES "users"("id") ON DELETE SET NULL
);

INSERT INTO "platform_budget_settings" ("id")
VALUES ('default')
ON CONFLICT ("id") DO NOTHING;