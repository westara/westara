-- Cash-flow sign: outflows negative, inflows positive (idempotent).
UPDATE "transactions"
SET
  "amount_eur" = CASE
    WHEN "transaction_type" IN ('buy', 'fee', 'transfer_out') THEN -abs("amount_eur"::numeric)
    WHEN "transaction_type" IN ('sell', 'dividend', 'transfer_in', 'staking', 'airdrop') THEN abs("amount_eur"::numeric)
    ELSE "amount_eur"
  END,
  "amount" = CASE
    WHEN "transaction_type" IN ('buy', 'fee', 'transfer_out') THEN -abs("amount"::numeric)
    WHEN "transaction_type" IN ('sell', 'dividend', 'transfer_in', 'staking', 'airdrop') THEN abs("amount"::numeric)
    ELSE "amount"
  END,
  "updated_at" = now();