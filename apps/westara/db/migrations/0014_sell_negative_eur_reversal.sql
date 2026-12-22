-- Sells negative; all other transaction types positive (idempotent).
UPDATE "transactions"
SET
  "amount_eur" = CASE
    WHEN "transaction_type" = 'sell' THEN -abs("amount_eur"::numeric)
    ELSE abs("amount_eur"::numeric)
  END,
  "amount" = CASE
    WHEN "transaction_type" = 'sell' THEN -abs("amount"::numeric)
    ELSE abs("amount"::numeric)
  END,
  "updated_at" = now();