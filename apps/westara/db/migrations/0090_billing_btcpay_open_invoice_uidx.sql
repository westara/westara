-- At most one open (pending/processing) BTCPay invoice per household + plan + kind.
-- Prevents concurrent checkout races from double-charging / double period extend.
--> statement-breakpoint
-- Expire older open duplicates so the unique index can apply cleanly.
WITH ranked AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY household_id, plan_id, kind
      ORDER BY created_at DESC NULLS LAST, id DESC
    ) AS rn
  FROM billing_btcpay_invoices
  WHERE status IN ('pending', 'processing')
)
UPDATE billing_btcpay_invoices AS b
SET
  status = 'expired',
  updated_at = now()
FROM ranked AS r
WHERE b.id = r.id
  AND r.rn > 1
  AND b.status IN ('pending', 'processing');
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "billing_btcpay_invoices_open_household_plan_kind_uidx"
  ON "billing_btcpay_invoices" ("household_id", "plan_id", "kind")
  WHERE "status" IN ('pending', 'processing');
