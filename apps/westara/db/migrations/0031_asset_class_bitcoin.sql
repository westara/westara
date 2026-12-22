-- Rename asset_class enum value crypto → bitcoin (BTC-only treasury positions).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'asset_class'
      AND e.enumlabel::text = 'crypto'
  ) THEN
    ALTER TYPE "asset_class" RENAME VALUE 'crypto' TO 'bitcoin';
  END IF;
END $$;