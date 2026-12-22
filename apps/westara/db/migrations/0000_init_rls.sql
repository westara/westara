-- Session-scoped tenant id (set by withUserDb via set_config('app.current_user_id', ...))
CREATE SCHEMA IF NOT EXISTS auth;--> statement-breakpoint
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT NULLIF(current_setting('app.current_user_id', true), '')::uuid $$;--> statement-breakpoint
CREATE TYPE "public"."account_type" AS ENUM('bank', 'broker', 'crypto_exchange', 'crypto_wallet', 'cash', 'other');--> statement-breakpoint
CREATE TYPE "public"."alert_type" AS ENUM('price_above', 'price_below', 'score_above', 'score_below', 'aum_change');--> statement-breakpoint
CREATE TYPE "public"."asset_class" AS ENUM('crypto', 'us_equity', 'eu_equity', 'etf', 'cash', 'other');--> statement-breakpoint
CREATE TYPE "public"."connection_status" AS ENUM('manual', 'connected', 'error', 'disconnected');--> statement-breakpoint
CREATE TYPE "public"."import_status" AS ENUM('pending', 'parsing', 'validating', 'importing', 'completed', 'failed');--> statement-breakpoint
CREATE TYPE "public"."momentum_signal" AS ENUM('strong', 'neutral', 'weak');--> statement-breakpoint
CREATE TYPE "public"."transaction_type" AS ENUM('buy', 'sell', 'dividend', 'transfer_in', 'transfer_out', 'fee', 'staking', 'airdrop');--> statement-breakpoint
CREATE TABLE "accounts_auth" (
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"provider" text NOT NULL,
	"provider_account_id" text NOT NULL,
	"refresh_token" text,
	"access_token" text,
	"expires_at" integer,
	"token_type" text,
	"scope" text,
	"id_token" text,
	"session_state" text,
	CONSTRAINT "accounts_auth_provider_provider_account_id_pk" PRIMARY KEY("provider","provider_account_id")
);
--> statement-breakpoint
CREATE TABLE "profiles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"display_name" text DEFAULT '' NOT NULL,
	"base_currency" char(3) DEFAULT 'EUR' NOT NULL,
	"timezone" text DEFAULT 'Europe/Berlin' NOT NULL,
	"cost_basis_method" text DEFAULT 'fifo' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "sessions" (
	"session_token" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"expires" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_settings" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"momentum_weights" jsonb DEFAULT '{"rsi":0.3,"macd":0.3,"strength_52w":0.4}'::jsonb NOT NULL,
	"alert_email" boolean DEFAULT false,
	"theme" text DEFAULT 'dark',
	"excel_parity_default" boolean DEFAULT false,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text,
	"email" text NOT NULL,
	"email_verified" timestamp,
	"image" text,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification_tokens" (
	"identifier" text NOT NULL,
	"token" text NOT NULL,
	"expires" timestamp NOT NULL,
	CONSTRAINT "verification_tokens_identifier_token_pk" PRIMARY KEY("identifier","token")
);
--> statement-breakpoint
CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"household_id" uuid,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"account_type" "account_type" DEFAULT 'broker' NOT NULL,
	"owner_label" text,
	"base_currency" char(3) DEFAULT 'EUR' NOT NULL,
	"connection_status" "connection_status" DEFAULT 'manual' NOT NULL,
	"external_account_id" text,
	"color" text DEFAULT '#6366f1',
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "accounts_user_id_slug_unique" UNIQUE("user_id","slug")
);
--> statement-breakpoint
ALTER TABLE "accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "ai_conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"title" text,
	"messages" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_conversations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"symbol" text,
	"alert_type" "alert_type" NOT NULL,
	"threshold" numeric(18, 6) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_triggered_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "alerts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "audit_log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"user_id" uuid,
	"action" text NOT NULL,
	"entity_type" text,
	"entity_id" uuid,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "audit_log" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "aum_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"snapshot_date" date NOT NULL,
	"total_aum" numeric(18, 2) NOT NULL,
	"total_cost" numeric(18, 2),
	"day_change" numeric(18, 2),
	"day_change_pct" numeric(8, 4),
	"btc_weight" numeric(8, 4),
	"breakdown" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "aum_snapshots_user_id_snapshot_date_unique" UNIQUE("user_id","snapshot_date")
);
--> statement-breakpoint
ALTER TABLE "aum_snapshots" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "budget_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"month" integer NOT NULL,
	"category" text NOT NULL,
	"planned" numeric(18, 2) DEFAULT '0' NOT NULL,
	"actual" numeric(18, 2) DEFAULT '0' NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "budget_entries_user_id_year_month_category_unique" UNIQUE("user_id","year","month","category")
);
--> statement-breakpoint
ALTER TABLE "budget_entries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "closed_positions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"symbol" text NOT NULL,
	"quantity" numeric(24, 8) NOT NULL,
	"open_date" date,
	"close_date" date NOT NULL,
	"open_price" numeric(18, 6),
	"close_price" numeric(18, 6),
	"cost_basis" numeric(18, 2),
	"proceeds" numeric(18, 2),
	"realized_pnl" numeric(18, 2),
	"realized_pct" numeric(8, 4),
	"holding_days" integer,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "closed_positions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "dividends" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"symbol" text NOT NULL,
	"payment_date" date NOT NULL,
	"amount" numeric(18, 2) NOT NULL,
	"currency" char(3) DEFAULT 'EUR' NOT NULL,
	"amount_eur" numeric(18, 2) NOT NULL,
	"withholding_tax" numeric(18, 2) DEFAULT '0',
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "dividends" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "holdings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"security_id" uuid,
	"symbol" text NOT NULL,
	"name" text,
	"asset_class" "asset_class" NOT NULL,
	"quantity" numeric(24, 8) DEFAULT '0' NOT NULL,
	"avg_cost" numeric(18, 6),
	"cost_basis" numeric(18, 2),
	"last_price" numeric(18, 6),
	"market_value" numeric(18, 2),
	"unrealized_pnl" numeric(18, 2),
	"unrealized_pct" numeric(8, 4),
	"weight_pct" numeric(8, 4),
	"sector" text,
	"roic" numeric(8, 4),
	"ev" numeric(18, 2),
	"ebitda" numeric(18, 2),
	"notes" text,
	"momentum_score" numeric(5, 2),
	"momentum_signal" "momentum_signal",
	"price_updated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "holdings_account_id_symbol_unique" UNIQUE("account_id","symbol")
);
--> statement-breakpoint
ALTER TABLE "holdings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "household_members" (
	"household_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text DEFAULT 'viewer' NOT NULL,
	CONSTRAINT "household_members_household_id_user_id_pk" PRIMARY KEY("household_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "household_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "households" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"owner_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "households" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "import_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"filename" text NOT NULL,
	"status" "import_status" DEFAULT 'pending' NOT NULL,
	"rows_total" integer DEFAULT 0,
	"rows_imported" integer DEFAULT 0,
	"errors" jsonb DEFAULT '[]'::jsonb,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "import_jobs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "momentum_signals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"symbol" text NOT NULL,
	"asset_class" "asset_class" NOT NULL,
	"rsi_14" numeric(6, 2),
	"macd" numeric(12, 6),
	"macd_signal" numeric(12, 6),
	"macd_histogram" numeric(12, 6),
	"strength_52w" numeric(6, 2),
	"composite_score" numeric(5, 2) NOT NULL,
	"signal" "momentum_signal" NOT NULL,
	"computed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "momentum_signals_user_id_symbol_asset_class_unique" UNIQUE("user_id","symbol","asset_class")
);
--> statement-breakpoint
ALTER TABLE "momentum_signals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "price_cache" (
	"symbol" text NOT NULL,
	"asset_class" "asset_class" NOT NULL,
	"price" numeric(18, 6) NOT NULL,
	"currency" char(3) DEFAULT 'USD' NOT NULL,
	"change_pct" numeric(8, 4),
	"volume" numeric(24, 2),
	"source" text NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "price_cache_symbol_asset_class_unique" UNIQUE("symbol","asset_class")
);
--> statement-breakpoint
ALTER TABLE "price_cache" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "price_history" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "price_history_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"symbol" text NOT NULL,
	"asset_class" "asset_class" NOT NULL,
	"price_date" date NOT NULL,
	"open" numeric(18, 6),
	"high" numeric(18, 6),
	"low" numeric(18, 6),
	"close" numeric(18, 6) NOT NULL,
	"volume" numeric(24, 2),
	CONSTRAINT "price_history_symbol_asset_class_price_date_unique" UNIQUE("symbol","asset_class","price_date")
);
--> statement-breakpoint
ALTER TABLE "price_history" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "securities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"symbol" text NOT NULL,
	"name" text,
	"asset_class" "asset_class" NOT NULL,
	"currency" char(3) DEFAULT 'USD' NOT NULL,
	"exchange" text,
	"coingecko_id" text,
	CONSTRAINT "securities_symbol_exchange_unique" UNIQUE("symbol","exchange")
);
--> statement-breakpoint
ALTER TABLE "securities" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"symbol" text NOT NULL,
	"transaction_type" "transaction_type" NOT NULL,
	"quantity" numeric(24, 8) NOT NULL,
	"price" numeric(18, 6),
	"amount" numeric(18, 2) NOT NULL,
	"fee" numeric(18, 2) DEFAULT '0',
	"currency" char(3) DEFAULT 'EUR' NOT NULL,
	"fx_rate" numeric(12, 6) DEFAULT '1',
	"amount_eur" numeric(18, 2) NOT NULL,
	"transaction_date" date NOT NULL,
	"notes" text,
	"import_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "transactions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "watchlist" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"symbol" text NOT NULL,
	"asset_class" "asset_class" NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "watchlist_user_id_symbol_unique" UNIQUE("user_id","symbol")
);
--> statement-breakpoint
ALTER TABLE "watchlist" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "accounts_auth" ADD CONSTRAINT "accounts_auth_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_id_users_id_fk" FOREIGN KEY ("id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aum_snapshots" ADD CONSTRAINT "aum_snapshots_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_entries" ADD CONSTRAINT "budget_entries_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "closed_positions" ADD CONSTRAINT "closed_positions_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "closed_positions" ADD CONSTRAINT "closed_positions_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dividends" ADD CONSTRAINT "dividends_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dividends" ADD CONSTRAINT "dividends_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holdings" ADD CONSTRAINT "holdings_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holdings" ADD CONSTRAINT "holdings_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holdings" ADD CONSTRAINT "holdings_security_id_securities_id_fk" FOREIGN KEY ("security_id") REFERENCES "public"."securities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_members" ADD CONSTRAINT "household_members_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_members" ADD CONSTRAINT "household_members_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "households" ADD CONSTRAINT "households_owner_id_profiles_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_jobs" ADD CONSTRAINT "import_jobs_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "momentum_signals" ADD CONSTRAINT "momentum_signals_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watchlist" ADD CONSTRAINT "watchlist_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "profiles" AS PERMISSIVE FOR SELECT TO public USING ("profiles"."id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "profiles" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("profiles"."id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "profiles" AS PERMISSIVE FOR UPDATE TO public USING ("profiles"."id" = (select auth.uid())) WITH CHECK ("profiles"."id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "profiles" AS PERMISSIVE FOR DELETE TO public USING ("profiles"."id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "user_settings" AS PERMISSIVE FOR SELECT TO public USING ("user_settings"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "user_settings" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("user_settings"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "user_settings" AS PERMISSIVE FOR UPDATE TO public USING ("user_settings"."user_id" = (select auth.uid())) WITH CHECK ("user_settings"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "user_settings" AS PERMISSIVE FOR DELETE TO public USING ("user_settings"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "accounts" AS PERMISSIVE FOR SELECT TO public USING ("accounts"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "accounts" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("accounts"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "accounts" AS PERMISSIVE FOR UPDATE TO public USING ("accounts"."user_id" = (select auth.uid())) WITH CHECK ("accounts"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "accounts" AS PERMISSIVE FOR DELETE TO public USING ("accounts"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "ai_conversations" AS PERMISSIVE FOR SELECT TO public USING ("ai_conversations"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "ai_conversations" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("ai_conversations"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "ai_conversations" AS PERMISSIVE FOR UPDATE TO public USING ("ai_conversations"."user_id" = (select auth.uid())) WITH CHECK ("ai_conversations"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "ai_conversations" AS PERMISSIVE FOR DELETE TO public USING ("ai_conversations"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "alerts" AS PERMISSIVE FOR SELECT TO public USING ("alerts"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "alerts" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("alerts"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "alerts" AS PERMISSIVE FOR UPDATE TO public USING ("alerts"."user_id" = (select auth.uid())) WITH CHECK ("alerts"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "alerts" AS PERMISSIVE FOR DELETE TO public USING ("alerts"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "audit_log" AS PERMISSIVE FOR SELECT TO public USING (("audit_log"."user_id" is null) or ("audit_log"."user_id" = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "audit_log" AS PERMISSIVE FOR INSERT TO public WITH CHECK (("audit_log"."user_id" is null) or ("audit_log"."user_id" = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "audit_log" AS PERMISSIVE FOR UPDATE TO public USING (("audit_log"."user_id" is null) or ("audit_log"."user_id" = (select auth.uid()))) WITH CHECK (("audit_log"."user_id" is null) or ("audit_log"."user_id" = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "audit_log" AS PERMISSIVE FOR DELETE TO public USING (("audit_log"."user_id" is null) or ("audit_log"."user_id" = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "aum_snapshots" AS PERMISSIVE FOR SELECT TO public USING ("aum_snapshots"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "aum_snapshots" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("aum_snapshots"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "aum_snapshots" AS PERMISSIVE FOR UPDATE TO public USING ("aum_snapshots"."user_id" = (select auth.uid())) WITH CHECK ("aum_snapshots"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "aum_snapshots" AS PERMISSIVE FOR DELETE TO public USING ("aum_snapshots"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "budget_entries" AS PERMISSIVE FOR SELECT TO public USING ("budget_entries"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "budget_entries" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("budget_entries"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "budget_entries" AS PERMISSIVE FOR UPDATE TO public USING ("budget_entries"."user_id" = (select auth.uid())) WITH CHECK ("budget_entries"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "budget_entries" AS PERMISSIVE FOR DELETE TO public USING ("budget_entries"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "closed_positions" AS PERMISSIVE FOR SELECT TO public USING ("closed_positions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "closed_positions" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("closed_positions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "closed_positions" AS PERMISSIVE FOR UPDATE TO public USING ("closed_positions"."user_id" = (select auth.uid())) WITH CHECK ("closed_positions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "closed_positions" AS PERMISSIVE FOR DELETE TO public USING ("closed_positions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "dividends" AS PERMISSIVE FOR SELECT TO public USING ("dividends"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "dividends" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("dividends"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "dividends" AS PERMISSIVE FOR UPDATE TO public USING ("dividends"."user_id" = (select auth.uid())) WITH CHECK ("dividends"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "dividends" AS PERMISSIVE FOR DELETE TO public USING ("dividends"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "holdings" AS PERMISSIVE FOR SELECT TO public USING ("holdings"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "holdings" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("holdings"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "holdings" AS PERMISSIVE FOR UPDATE TO public USING ("holdings"."user_id" = (select auth.uid())) WITH CHECK ("holdings"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "holdings" AS PERMISSIVE FOR DELETE TO public USING ("holdings"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "household_members" AS PERMISSIVE FOR SELECT TO public USING ("household_members"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "household_members" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("household_members"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "household_members" AS PERMISSIVE FOR UPDATE TO public USING ("household_members"."user_id" = (select auth.uid())) WITH CHECK ("household_members"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "household_members" AS PERMISSIVE FOR DELETE TO public USING ("household_members"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "households" AS PERMISSIVE FOR SELECT TO public USING ("households"."owner_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "households" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("households"."owner_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "households" AS PERMISSIVE FOR UPDATE TO public USING ("households"."owner_id" = (select auth.uid())) WITH CHECK ("households"."owner_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "households" AS PERMISSIVE FOR DELETE TO public USING ("households"."owner_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "import_jobs" AS PERMISSIVE FOR SELECT TO public USING ("import_jobs"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "import_jobs" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("import_jobs"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "import_jobs" AS PERMISSIVE FOR UPDATE TO public USING ("import_jobs"."user_id" = (select auth.uid())) WITH CHECK ("import_jobs"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "import_jobs" AS PERMISSIVE FOR DELETE TO public USING ("import_jobs"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "momentum_signals" AS PERMISSIVE FOR SELECT TO public USING ("momentum_signals"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "momentum_signals" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("momentum_signals"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "momentum_signals" AS PERMISSIVE FOR UPDATE TO public USING ("momentum_signals"."user_id" = (select auth.uid())) WITH CHECK ("momentum_signals"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "momentum_signals" AS PERMISSIVE FOR DELETE TO public USING ("momentum_signals"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "price_cache" AS PERMISSIVE FOR SELECT TO public USING (true);--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "price_cache" AS PERMISSIVE FOR INSERT TO public WITH CHECK (false);--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "price_cache" AS PERMISSIVE FOR UPDATE TO public USING (false) WITH CHECK (false);--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "price_cache" AS PERMISSIVE FOR DELETE TO public USING (false);--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "price_history" AS PERMISSIVE FOR SELECT TO public USING (true);--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "price_history" AS PERMISSIVE FOR INSERT TO public WITH CHECK (false);--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "price_history" AS PERMISSIVE FOR UPDATE TO public USING (false) WITH CHECK (false);--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "price_history" AS PERMISSIVE FOR DELETE TO public USING (false);--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "securities" AS PERMISSIVE FOR SELECT TO public USING (true);--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "securities" AS PERMISSIVE FOR INSERT TO public WITH CHECK (false);--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "securities" AS PERMISSIVE FOR UPDATE TO public USING (false) WITH CHECK (false);--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "securities" AS PERMISSIVE FOR DELETE TO public USING (false);--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "transactions" AS PERMISSIVE FOR SELECT TO public USING ("transactions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "transactions" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("transactions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "transactions" AS PERMISSIVE FOR UPDATE TO public USING ("transactions"."user_id" = (select auth.uid())) WITH CHECK ("transactions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "transactions" AS PERMISSIVE FOR DELETE TO public USING ("transactions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-select" ON "watchlist" AS PERMISSIVE FOR SELECT TO public USING ("watchlist"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-insert" ON "watchlist" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("watchlist"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-update" ON "watchlist" AS PERMISSIVE FOR UPDATE TO public USING ("watchlist"."user_id" = (select auth.uid())) WITH CHECK ("watchlist"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "crud-public-policy-delete" ON "watchlist" AS PERMISSIVE FOR DELETE TO public USING ("watchlist"."user_id" = (select auth.uid()));