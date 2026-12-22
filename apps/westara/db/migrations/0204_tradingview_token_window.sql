-- Shared per-token window so every server process counts the same webhook.

ALTER TABLE "tradingview_webhook_tokens"
  ADD COLUMN IF NOT EXISTS "rate_window_started_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "tradingview_webhook_tokens"
  ADD COLUMN IF NOT EXISTS "rate_window_count" integer DEFAULT 0 NOT NULL;
