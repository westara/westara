-- Drops the F7b slot link. Linked Holen/manual rows become soft slots again,
-- so a re-upload of the linked file lines may skip against them as before.
DROP INDEX IF EXISTS "budget_transactions_linked_import_hash_unique";
ALTER TABLE "budget_transactions" DROP COLUMN IF EXISTS "linked_import_hash";
