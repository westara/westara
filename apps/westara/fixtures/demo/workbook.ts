import type { DemoDataset } from "./types";

/**
 * Import-shaped JSON built from typed rows.
 * This is the data-export scenario. It is not a second book.
 */
export function buildDemoImportWorkbook(dataset: DemoDataset): {
  schema: "westara.import";
  version: 1;
  sheets: {
    Accounts: Array<{
      Name: string;
      Type: string;
      Currency: string;
    }>;
    Holdings: Array<{
      Symbol: string;
      Account: string;
      Qty: string;
      AssetClass: string;
      PricingTicker: string | null;
    }>;
  };
} {
  const familyAccounts = dataset.accounts.filter(
    (row) => row.householdId === "family",
  );
  const familyHoldings = dataset.holdings.filter(
    (row) => row.householdId === "family",
  );
  return {
    schema: "westara.import",
    version: 1,
    sheets: {
      Accounts: familyAccounts.map((row) => ({
        Name: row.name,
        Type: row.accountType,
        Currency: row.currency,
      })),
      Holdings: familyHoldings.map((row) => ({
        Symbol: row.symbol,
        Account: row.accountSlug,
        Qty: row.quantity,
        AssetClass: row.assetClass,
        PricingTicker: row.pricingTicker,
      })),
    },
  };
}
