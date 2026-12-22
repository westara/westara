-- BTCPay renewals / open attempts / lifecycle lookups
CREATE INDEX IF NOT EXISTS "household_billing_btcpay_renewal_idx"
  ON "household_billing" ("payment_method", "subscription_status", "current_period_end")
  WHERE "payment_method" = 'btcpay';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "billing_btcpay_invoices_household_status_idx"
  ON "billing_btcpay_invoices" ("household_id", "status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "billing_btcpay_invoices_kind_status_idx"
  ON "billing_btcpay_invoices" ("kind", "status")
  WHERE "status" IN ('pending', 'processing');
