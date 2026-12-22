-- Ops-editable legal operator identity (Imprint / email footer / marketing).
-- Owner connection only (withOwnerDb / withServiceDb). No tenant RLS.

CREATE TABLE IF NOT EXISTS "platform_legal_operator" (
  "id" text PRIMARY KEY DEFAULT 'default',
  "payload" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_by" uuid REFERENCES "users"("id") ON DELETE SET NULL
);

INSERT INTO "platform_legal_operator" ("id")
VALUES ('default')
ON CONFLICT ("id") DO NOTHING;
