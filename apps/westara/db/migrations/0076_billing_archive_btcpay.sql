-- Snapshot BTCPay rail on household billing archive (disputes / deleted households)
ALTER TABLE "household_billing_archive" ADD COLUMN IF NOT EXISTS "payment_method" text;
--> statement-breakpoint
ALTER TABLE "household_billing_archive" ADD COLUMN IF NOT EXISTS "btcpay_invoice_id" text;
