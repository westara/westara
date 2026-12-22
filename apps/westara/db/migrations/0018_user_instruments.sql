CREATE TABLE IF NOT EXISTS "user_instruments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "symbol" text NOT NULL,
  "name" text,
  "asset_class" "asset_class" NOT NULL,
  "pricing_ticker" text NOT NULL,
  "coingecko_id" text,
  "quote_verified_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "user_instruments_user_symbol_unique" UNIQUE("user_id", "symbol")
);

ALTER TABLE "user_instruments" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "user_instruments_select" ON "user_instruments"
  FOR SELECT TO public
  USING ("user_id" = (SELECT auth.uid()));

CREATE POLICY "user_instruments_insert" ON "user_instruments"
  FOR INSERT TO public
  WITH CHECK ("user_id" = (SELECT auth.uid()));

CREATE POLICY "user_instruments_update" ON "user_instruments"
  FOR UPDATE TO public
  USING ("user_id" = (SELECT auth.uid()))
  WITH CHECK ("user_id" = (SELECT auth.uid()));

CREATE POLICY "user_instruments_delete" ON "user_instruments"
  FOR DELETE TO public
  USING ("user_id" = (SELECT auth.uid()));