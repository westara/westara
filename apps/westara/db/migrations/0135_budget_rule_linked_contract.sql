-- Schuldenrückzahlung rule files one Darlehensvertrag. The contract points at the Kredit.

ALTER TABLE "budget_rules"
  ADD COLUMN IF NOT EXISTS "linked_contract_id" uuid REFERENCES "household_contracts"("id") ON DELETE SET NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "budget_rules_linked_contract_idx"
  ON "budget_rules" ("linked_contract_id")
  WHERE "linked_contract_id" IS NOT NULL;
