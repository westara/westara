-- Hide confirmed "no" answers for own-account transfer proposals.
-- Stores account-id pairs and a date only. No IBAN, payee, or amount.
ALTER TABLE "user_settings"
  ADD COLUMN IF NOT EXISTS "own_transfer_dismissals" jsonb DEFAULT '[]'::jsonb NOT NULL;
