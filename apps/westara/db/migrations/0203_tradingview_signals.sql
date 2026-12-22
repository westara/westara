-- TradingView alert intake. The raw webhook token is not stored.
-- A signal never changes a holding.

CREATE TABLE IF NOT EXISTS "tradingview_webhook_tokens" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "household_id" uuid,
  "token_hash" text NOT NULL,
  "token_hint" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "revoked_at" timestamp with time zone,
  "last_used_at" timestamp with time zone,
  CONSTRAINT "tradingview_webhook_tokens_user_id_profiles_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "tradingview_webhook_tokens_household_id_households_id_fk"
    FOREIGN KEY ("household_id") REFERENCES "public"."households"("id")
    ON DELETE set null ON UPDATE no action,
  CONSTRAINT "tradingview_webhook_tokens_hash_check"
    CHECK ("token_hash" ~ '^[a-f0-9]{64}$'),
  CONSTRAINT "tradingview_webhook_tokens_hint_check"
    CHECK (char_length("token_hint") = 4)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "tradingview_webhook_tokens_hash_uidx"
  ON "tradingview_webhook_tokens" ("token_hash");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "tradingview_webhook_tokens_live_user_uidx"
  ON "tradingview_webhook_tokens" ("user_id")
  WHERE "revoked_at" IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tradingview_webhook_tokens_user_idx"
  ON "tradingview_webhook_tokens" ("user_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "tradingview_signals" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "household_id" uuid,
  "token_id" uuid,
  "source" text DEFAULT 'tradingview' NOT NULL,
  "received_at" timestamp with time zone DEFAULT now() NOT NULL,
  "content_kind" text NOT NULL,
  "raw_payload" text NOT NULL,
  "parse_error" boolean DEFAULT false NOT NULL,
  "suspicious" boolean DEFAULT false NOT NULL,
  "symbol" text,
  "action" text,
  "price" numeric(18, 6),
  "message" text,
  "event_at" timestamp with time zone,
  "holding_id" uuid,
  "account_id" uuid,
  "archived_at" timestamp with time zone,
  "purge_after" timestamp with time zone DEFAULT (now() + interval '90 days') NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "tradingview_signals_user_id_profiles_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "tradingview_signals_household_id_households_id_fk"
    FOREIGN KEY ("household_id") REFERENCES "public"."households"("id")
    ON DELETE set null ON UPDATE no action,
  CONSTRAINT "tradingview_signals_token_id_tokens_id_fk"
    FOREIGN KEY ("token_id") REFERENCES "public"."tradingview_webhook_tokens"("id")
    ON DELETE set null ON UPDATE no action,
  CONSTRAINT "tradingview_signals_holding_id_holdings_id_fk"
    FOREIGN KEY ("holding_id") REFERENCES "public"."holdings"("id")
    ON DELETE set null ON UPDATE no action,
  CONSTRAINT "tradingview_signals_account_id_accounts_id_fk"
    FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id")
    ON DELETE set null ON UPDATE no action,
  CONSTRAINT "tradingview_signals_source_check"
    CHECK ("source" = 'tradingview'),
  CONSTRAINT "tradingview_signals_content_kind_check"
    CHECK ("content_kind" in ('json', 'text')),
  CONSTRAINT "tradingview_signals_raw_len_check"
    CHECK (char_length("raw_payload") <= 49152),
  CONSTRAINT "tradingview_signals_message_len_check"
    CHECK ("message" is null or char_length("message") <= 2000),
  CONSTRAINT "tradingview_signals_symbol_len_check"
    CHECK ("symbol" is null or char_length("symbol") <= 32),
  CONSTRAINT "tradingview_signals_action_len_check"
    CHECK ("action" is null or char_length("action") <= 16)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tradingview_signals_user_received_idx"
  ON "tradingview_signals" ("user_id", "received_at" DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tradingview_signals_user_symbol_idx"
  ON "tradingview_signals" ("user_id", "symbol");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tradingview_signals_holding_idx"
  ON "tradingview_signals" ("holding_id")
  WHERE "holding_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tradingview_signals_purge_idx"
  ON "tradingview_signals" ("purge_after");
--> statement-breakpoint
ALTER TABLE "tradingview_webhook_tokens" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "tradingview_webhook_tokens" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "tradingview_signals" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "tradingview_signals" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "tradingview_webhook_tokens_select" ON "tradingview_webhook_tokens"
  FOR SELECT TO public
  USING ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
CREATE POLICY "tradingview_webhook_tokens_insert" ON "tradingview_webhook_tokens"
  FOR INSERT TO public
  WITH CHECK ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
CREATE POLICY "tradingview_webhook_tokens_update" ON "tradingview_webhook_tokens"
  FOR UPDATE TO public
  USING ("user_id" = (SELECT captain.uid()))
  WITH CHECK ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
CREATE POLICY "tradingview_webhook_tokens_delete" ON "tradingview_webhook_tokens"
  FOR DELETE TO public
  USING ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
CREATE POLICY "tradingview_signals_select" ON "tradingview_signals"
  FOR SELECT TO public
  USING ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
CREATE POLICY "tradingview_signals_insert" ON "tradingview_signals"
  FOR INSERT TO public
  WITH CHECK ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
CREATE POLICY "tradingview_signals_update" ON "tradingview_signals"
  FOR UPDATE TO public
  USING ("user_id" = (SELECT captain.uid()))
  WITH CHECK ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
CREATE POLICY "tradingview_signals_delete" ON "tradingview_signals"
  FOR DELETE TO public
  USING ("user_id" = (SELECT captain.uid()));
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "tradingview_webhook_tokens" TO captain_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "tradingview_signals" TO captain_app;
  END IF;
END $$;
