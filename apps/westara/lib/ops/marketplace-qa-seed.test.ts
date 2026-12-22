import { describe, expect, it } from "vitest";

import { isArt9ExcludedCategory } from "@/lib/captain/ai/art9-exclusions-shared";
import {
  marketplaceQaAccounts,
  marketplaceQaBudgetEntries,
  marketplaceQaContracts,
  marketplaceQaHoldings,
  marketplaceQaIlliquidPriorMarker,
  marketplaceQaImportHash,
  marketplaceQaLogbookBuys,
  marketplaceQaRules,
  marketplaceQaTransactions,
  parseMarketplaceQaIlliquidPrior,
  QA_MARKETPLACE_NOTE,
  QA_MARKETPLACE_PAYEE_PREFIX,
  QA_MARKETPLACE_RULE_PATTERN_PREFIX,
  QA_MARKETPLACE_SLICE,
  QA_MARKETPLACE_SLUG_PREFIX,
} from "@/lib/ops/marketplace-qa-seed-shared";

const FIXED_RECURRENCE = new Set([
  "monthly",
  "quarterly",
  "half_yearly",
  "yearly",
]);

describe("marketplace QA seed plan", () => {
  it("keeps a three-month German-family slice and the synthetic marker", () => {
    const rows = marketplaceQaBudgetEntries();
    expect(rows.length).toBeGreaterThan(20);
    const months = new Set(rows.map((row) => `${row.year}-${row.month}`));
    expect([...months].sort()).toEqual(
      QA_MARKETPLACE_SLICE.map(
        (month) => `${month.year}-${month.month}`,
      ).sort(),
    );
    const flows = new Set(rows.map((row) => row.flow));
    expect(flows.has("income")).toBe(true);
    expect(flows.has("expense")).toBe(true);
    const keys = new Set(
      rows.map((row) =>
        [
          row.year,
          row.month,
          row.category,
          row.entryKind,
          row.recurrence,
          row.flow,
        ].join("|"),
      ),
    );
    expect(keys.size).toBe(rows.length);
    for (const row of rows) {
      expect(row.notes).toBe(QA_MARKETPLACE_NOTE);
      expect(isArt9ExcludedCategory(row.category)).toBe(false);
      expect(row.notes).not.toMatch(/Lena|Ingenieur|Büro/i);
      if (row.entryKind === "fixed") {
        expect(FIXED_RECURRENCE.has(row.recurrence)).toBe(true);
      } else {
        expect(row.recurrence).toBe("");
      }
    }
  });

  it("names every booking, rule, contract, and account as synthetic", () => {
    const txs = marketplaceQaTransactions();
    expect(txs.length).toBeGreaterThanOrEqual(5);
    expect(txs.some((row) => row.flow === "income")).toBe(true);
    expect(txs.some((row) => row.flow === "expense")).toBe(true);
    for (const row of txs) {
      expect(row.payee.startsWith(`${QA_MARKETPLACE_PAYEE_PREFIX} `)).toBe(
        true,
      );
    }
    expect(marketplaceQaRules().length).toBeGreaterThanOrEqual(2);
    for (const rule of marketplaceQaRules()) {
      expect(
        rule.normalizedPattern.startsWith(QA_MARKETPLACE_RULE_PATTERN_PREFIX),
      ).toBe(true);
      expect(
        rule.payeeContains.startsWith(`${QA_MARKETPLACE_PAYEE_PREFIX} `),
      ).toBe(true);
    }
    expect(marketplaceQaContracts().length).toBeGreaterThanOrEqual(2);
    for (const contract of marketplaceQaContracts()) {
      expect(
        contract.displayName.startsWith(`${QA_MARKETPLACE_PAYEE_PREFIX} `),
      ).toBe(true);
    }
    expect(marketplaceQaHoldings().length).toBeGreaterThanOrEqual(2);
    const accounts = marketplaceQaAccounts();
    expect(
      accounts.filter((row) => row.accountType === "bank_portfolio"),
    ).toHaveLength(1);
    expect(
      accounts.filter(
        (row) =>
          row.accountType === "vehicle" || row.accountType === "valuable",
      ).length,
    ).toBeGreaterThanOrEqual(2);
    for (const account of accounts) {
      expect(account.slug.startsWith(QA_MARKETPLACE_SLUG_PREFIX)).toBe(true);
      expect(account.name.startsWith(`${QA_MARKETPLACE_PAYEE_PREFIX} `)).toBe(
        true,
      );
      expect(account.slug).not.toContain("portemonnaie");
    }
  });

  it("plans two depot logbook buys aligned with the holdings", () => {
    const buys = marketplaceQaLogbookBuys();
    const holdings = new Map(
      marketplaceQaHoldings().map((row) => [row.symbol, row]),
    );
    expect(buys.map((row) => row.symbol)).toEqual(["QASYNTH1", "QASYNTH2"]);
    expect(buys.map((row) => marketplaceQaImportHash(row.key))).toEqual([
      "qa-synthetic-marketplace:logbook-buy-qasynth1",
      "qa-synthetic-marketplace:logbook-buy-qasynth2",
    ]);
    for (const buy of buys) {
      const holding = holdings.get(buy.symbol);
      expect(holding).toBeDefined();
      expect(buy.transactionType).toBe("buy");
      expect(buy.name).toBe(holding?.name);
      expect(buy.quantity).toBe(holding?.quantity);
      expect(buy.price).toBe(holding?.lastPrice);
      expect(buy.amount).toBe(holding?.marketValue);
      expect(buy.amountEur).toBe(`-${holding?.marketValue}`);
      expect(Number(buy.quantity) * Number(buy.price)).toBe(Number(buy.amount));
      expect(buy.currency).toBe("EUR");
      expect(buy.fxRate).toBe("1");
      expect(buy.transactionDate >= "2026-08-01").toBe(true);
      expect(buy.transactionDate <= "2026-10-31").toBe(true);
    }
  });

  it("round-trips the Sachwerte prior bit", () => {
    expect(
      parseMarketplaceQaIlliquidPrior(marketplaceQaIlliquidPriorMarker(false)),
    ).toBe(false);
    expect(
      parseMarketplaceQaIlliquidPrior(marketplaceQaIlliquidPriorMarker(true)),
    ).toBe(true);
    expect(parseMarketplaceQaIlliquidPrior("QA SYNTHETIC")).toBeNull();
    expect(parseMarketplaceQaIlliquidPrior(null)).toBeNull();
  });
});
