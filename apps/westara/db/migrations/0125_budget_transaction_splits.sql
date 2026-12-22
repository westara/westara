-- Actuals split v1: bank booking stays identity; category parts are legs.
-- Unique (user_id, import_hash) is unchanged (partial — several NULL hashes allowed).
-- Cardinality (≥ 2 legs per identity) is a domain snapshot invariant, not a row CHECK.

ALTER TABLE "budget_transactions"
  ADD COLUMN IF NOT EXISTS "split_parent_id" uuid,
  ADD COLUMN IF NOT EXISTS "split_role" text;

ALTER TABLE "budget_transactions"
  ADD CONSTRAINT "budget_transactions_split_parent_id_fk"
  FOREIGN KEY ("split_parent_id") REFERENCES "budget_transactions"("id")
  ON DELETE cascade ON UPDATE no action;

ALTER TABLE "budget_transactions"
  ADD CONSTRAINT "budget_transactions_split_role_check"
  CHECK (
    ("split_role" IS NULL AND "split_parent_id" IS NULL)
    OR ("split_role" = 'identity' AND "split_parent_id" IS NULL)
    OR (
      "split_role" = 'leg'
      AND "split_parent_id" IS NOT NULL
      AND "import_hash" IS NULL
    )
  );

CREATE INDEX IF NOT EXISTS "budget_transactions_split_parent_id_idx"
  ON "budget_transactions" USING btree ("user_id", "split_parent_id")
  WHERE "split_parent_id" IS NOT NULL;
