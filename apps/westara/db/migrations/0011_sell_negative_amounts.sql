-- Sell proceeds leave the account — store amount and amount_eur as negative.
-- Idempotent: re-running keeps sells negative.
UPDATE "transactions"
SET
  "amount_eur" = -abs("amount_eur"::numeric),
  "amount" = -abs("amount"::numeric),
  "updated_at" = now()
WHERE "transaction_type" = 'sell';