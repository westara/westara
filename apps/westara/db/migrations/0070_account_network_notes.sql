-- Optional BTC network + free-text notes for account identity (P1/P2).

ALTER TABLE "accounts"
  ADD COLUMN IF NOT EXISTS "network" text,
  ADD COLUMN IF NOT EXISTS "notes" text;
