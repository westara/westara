-- Retired transaction types: remap any existing rows before UI/API drop them.
UPDATE "transactions"
SET
  "transaction_type" = 'dividend',
  "updated_at" = now()
WHERE "transaction_type" = 'staking';

UPDATE "transactions"
SET
  "transaction_type" = 'transfer_in',
  "updated_at" = now()
WHERE "transaction_type" = 'airdrop';