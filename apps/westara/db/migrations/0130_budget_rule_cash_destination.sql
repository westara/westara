-- ATM Kontotransfer rules name the manual cash account that receives the logbook deposit.

ALTER TABLE "budget_rules"
  ADD COLUMN IF NOT EXISTS "destination_account_id" uuid REFERENCES "accounts"("id") ON DELETE SET NULL;
