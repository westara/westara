ALTER TABLE "accounts" ALTER COLUMN "account_type" DROP DEFAULT;
--> statement-breakpoint
ALTER TABLE "accounts" ALTER COLUMN "account_type" SET DATA TYPE text USING "account_type"::text;
--> statement-breakpoint
UPDATE "accounts" SET "account_type" = CASE "account_type"
  WHEN 'cash' THEN 'bank_cash'
  WHEN 'bank' THEN 'bank_portfolio'
  WHEN 'broker' THEN 'bank_portfolio'
  WHEN 'crypto_wallet' THEN 'btc_wallet'
  WHEN 'crypto_exchange' THEN 'btc_exchange'
  WHEN 'other' THEN 'other'
  ELSE 'other'
END;
--> statement-breakpoint
DROP TYPE "public"."account_type";
--> statement-breakpoint
CREATE TYPE "public"."account_type" AS ENUM(
  'bank_cash',
  'bank_portfolio',
  'btc_wallet',
  'btc_exchange',
  'other'
);
--> statement-breakpoint
ALTER TABLE "accounts"
  ALTER COLUMN "account_type" SET DATA TYPE "account_type"
  USING "account_type"::"account_type";
--> statement-breakpoint
ALTER TABLE "accounts" ALTER COLUMN "account_type" SET DEFAULT 'bank_portfolio';