ALTER TABLE "user_settings" ADD COLUMN IF NOT EXISTS "discord_webhook_url" text;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN IF NOT EXISTS "discord_alert_fires" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN IF NOT EXISTS "discord_bridge_digest" boolean DEFAULT false NOT NULL;