-- Portemonnaie S3 F5: undo stack for cash splits. On the split IDENTITY row
-- (never recreated by a re-split): cumulative count of non-remainder lines
-- after each Aufteilen step, e.g. {1,2} = step 1 made line 1, step 2 line 2.
-- Additive, nullable, no backfill (NULL = one step). No amounts, no text.
-- Rollback: db/rollbacks/0173_cash_split_steps.down.sql. Do not edit after apply.

ALTER TABLE "budget_transactions" ADD COLUMN IF NOT EXISTS "cash_split_steps" integer[];
