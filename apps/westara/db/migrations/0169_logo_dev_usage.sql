-- Daily Logo.dev spend and shared backoff. No payee, user, or booking line.
-- Owner writes. App connections cannot read or write.

CREATE TABLE IF NOT EXISTS "logo_dev_usage" (
  "day_utc" date NOT NULL,
  "kind" text NOT NULL,
  "count" integer DEFAULT 0 NOT NULL,
  "blocked_until" timestamptz,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "logo_dev_usage_pk" PRIMARY KEY ("day_utc", "kind"),
  CONSTRAINT "logo_dev_usage_kind_check" CHECK ("kind" IN ('transaction', 'search', 'logo')),
  CONSTRAINT "logo_dev_usage_count_check" CHECK ("count" >= 0)
);

ALTER TABLE "logo_dev_usage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "logo_dev_usage" FORCE ROW LEVEL SECURITY;

CREATE POLICY "logo_dev_usage_none" ON "logo_dev_usage"
  AS PERMISSIVE FOR ALL TO public
  USING (false)
  WITH CHECK (false);
