import { describe, expect, it } from "vitest";

import { BUDGET_ACCOUNT_TRANSFER_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";
import {
  distinctiveAccountRuleNeedle,
  mergeStarterBudgetRulesOffered,
  planStarterBudgetRules,
  starterBudgetRuleOfferedKey,
  starterCategoryRuleCandidates,
  starterRuleAccounts,
  starterTransferRuleCandidates,
} from "@/lib/captain/budget/budget-rules-starter-shared";

describe("distinctiveAccountRuleNeedle", () => {
  it("skips generic and starter-shell names", () => {
    expect(distinctiveAccountRuleNeedle("Giro")).toBeNull();
    expect(distinctiveAccountRuleNeedle("Kontokorrent")).toBeNull();
    expect(distinctiveAccountRuleNeedle("Checking")).toBeNull();
    expect(distinctiveAccountRuleNeedle("Giro (Start)")).toBeNull();
    expect(distinctiveAccountRuleNeedle("Checking (starter)")).toBeNull();
    expect(distinctiveAccountRuleNeedle("Kreditkarte")).toBeNull();
    expect(distinctiveAccountRuleNeedle("Savings")).toBeNull();
    expect(distinctiveAccountRuleNeedle("Tagesgeld")).toBeNull();
    expect(distinctiveAccountRuleNeedle("Sparen")).toBeNull();
  });

  it("keeps captain-typed distinctive names", () => {
    expect(distinctiveAccountRuleNeedle("ING Extra-Konto")).toBe("ing extra");
    expect(distinctiveAccountRuleNeedle("Giro Volksbank")).toBe("volksbank");
    expect(distinctiveAccountRuleNeedle("Revolut")).toBe("revolut");
    expect(distinctiveAccountRuleNeedle("Commerzbank Giro")).toBe(
      "commerzbank",
    );
    expect(distinctiveAccountRuleNeedle("ING Tagesgeld")).toBe("ing tagesgeld");
  });

  it("allows short bank codes with a digit or 3 letters, not suffix ing", () => {
    expect(distinctiveAccountRuleNeedle("N26")).toBe("n26");
    expect(distinctiveAccountRuleNeedle("DKB")).toBe("dkb");
    expect(distinctiveAccountRuleNeedle("ING")).toBeNull();
  });

  it("never uses IBAN-like names as needles", () => {
    expect(
      distinctiveAccountRuleNeedle("DE89 3704 0044 0532 0130 00"),
    ).toBeNull();
    expect(distinctiveAccountRuleNeedle("DE89370400440532013000")).toBeNull();
    expect(
      distinctiveAccountRuleNeedle("Giro DE89 3704 0044 0532 0130 00"),
    ).toBeNull();
    expect(
      distinctiveAccountRuleNeedle("Giro DE89370400440532013000"),
    ).toBeNull();
  });
});

describe("starterRuleAccounts", () => {
  it("keeps cash and depot hosts, drops other/illiquid/inactive", () => {
    expect(
      starterRuleAccounts([
        { name: "Giro", accountType: "bank_cash" },
        { name: "Depot", accountType: "bank_portfolio" },
        { name: "Loan", accountType: "other" },
        { name: "House", accountType: "home" },
        { name: "Old Giro", accountType: "bank_cash", isActive: false },
      ]).map((row) => row.name),
    ).toEqual(["Giro", "Depot"]);
  });
});

describe("starterTransferRuleCandidates", () => {
  it("emits expense and income Account transfer rules with display payee", () => {
    const rows = starterTransferRuleCandidates([
      { name: "ING Extra-Konto", accountType: "bank_cash" },
      { name: "Giro", accountType: "bank_cash" },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.flow).sort()).toEqual(["expense", "income"]);
    expect(rows[0]?.category).toBe(BUDGET_ACCOUNT_TRANSFER_CATEGORY);
    expect(rows[0]?.payeeContains).toBe("ing extra");
    expect(rows[0]?.displayPayee).toBe("ING Extra-Konto");
    expect(rows[0]?.kind).toBe("transfer");
  });

  it("dedupes two accounts that fold to the same needle", () => {
    const rows = starterTransferRuleCandidates([
      { name: "Revolut", accountType: "bank_cash" },
      { name: "revolut", accountType: "bank_cash" },
    ]);
    expect(rows).toHaveLength(2);
  });
});

describe("planStarterBudgetRules", () => {
  it("does not seed on account_change before the first bank ingest", () => {
    const plan = planStarterBudgetRules({
      mode: "account_change",
      accounts: [{ name: "Revolut", accountType: "bank_cash" }],
      offered: [],
      existingRules: [],
    });
    expect(plan.toInsert).toEqual([]);
    expect(plan.offeredKeys).toEqual([]);
  });

  it("seeds brand pack, card settlement, and distinctive transfers on first ingest", () => {
    const plan = planStarterBudgetRules({
      mode: "bank_ingest",
      accounts: [
        { name: "Giro", accountType: "bank_cash" },
        { name: "ING Extra-Konto", accountType: "bank_cash" },
      ],
      offered: [],
      existingRules: [],
    });
    const needles = new Set(plan.toInsert.map((row) => row.payeeContains));
    expect(needles.has("rewe")).toBe(true);
    expect(needles.has("kindergeld")).toBe(true);
    expect(needles.has("kartenabrechnung")).toBe(true);
    expect(needles.has("wertpapierabrechnung")).toBe(true);
    expect(needles.has("umbuchung")).toBe(true);
    expect(needles.has("ing extra")).toBe(true);
    expect(needles.has("giro")).toBe(false);
    expect(needles.has("netto")).toBe(false);
    expect(plan.toInsert.some((row) => row.kind === "category")).toBe(true);
    expect(plan.offeredKeys.length).toBeGreaterThan(plan.toInsert.length - 1);
  });

  it("skips needles already offered or covered by an existing rule", () => {
    const offered = [
      starterBudgetRuleOfferedKey("expense", "rewe"),
      starterBudgetRuleOfferedKey("income", "kindergeld"),
    ];
    const plan = planStarterBudgetRules({
      mode: "bank_ingest",
      accounts: [{ name: "Revolut", accountType: "bank_cash" }],
      offered,
      existingRules: [
        {
          payeeContains: "revolut",
          category: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
          flow: "expense",
          amountMin: null,
          amountMax: null,
        },
      ],
    });
    expect(plan.toInsert.some((row) => row.payeeContains === "rewe")).toBe(
      false,
    );
    expect(
      plan.toInsert.some(
        (row) => row.payeeContains === "revolut" && row.flow === "expense",
      ),
    ).toBe(false);
    expect(
      plan.toInsert.some(
        (row) => row.payeeContains === "revolut" && row.flow === "income",
      ),
    ).toBe(true);
  });

  it("adds new settlement needles on a later ingest after an older pack", () => {
    const oldSettlement = ["kartenabrechnung", "visa abrechnung"];
    const offered = oldSettlement.flatMap((needle) => [
      starterBudgetRuleOfferedKey("expense", needle),
      starterBudgetRuleOfferedKey("income", needle),
    ]);
    const plan = planStarterBudgetRules({
      mode: "bank_ingest",
      accounts: [],
      offered,
      existingRules: [],
    });
    const needles = new Set(plan.toInsert.map((row) => row.payeeContains));
    expect(needles.has("wertpapierabrechnung")).toBe(true);
    expect(needles.has("umbuchung")).toBe(true);
    expect(needles.has("kartenabrechnung")).toBe(false);
    expect(plan.toInsert.every((row) => row.kind === "settlement")).toBe(true);
  });

  it("adds only new transfer needles on a later bank ingest", () => {
    const first = planStarterBudgetRules({
      mode: "bank_ingest",
      accounts: [{ name: "Revolut", accountType: "bank_cash" }],
      offered: [],
      existingRules: [],
    });
    const second = planStarterBudgetRules({
      mode: "bank_ingest",
      accounts: [
        { name: "Revolut", accountType: "bank_cash" },
        { name: "DKB Extra", accountType: "bank_cash" },
      ],
      offered: mergeStarterBudgetRulesOffered([], first.offeredKeys),
      existingRules: first.toInsert,
    });
    expect(second.toInsert.every((row) => row.kind === "transfer")).toBe(true);
    expect(
      second.toInsert.every((row) => row.payeeContains === "dkb extra"),
    ).toBe(true);
    expect(second.toInsert).toHaveLength(2);
  });

  it("does not resurrect a deleted starter needle", () => {
    const offered = mergeStarterBudgetRulesOffered(
      [],
      starterCategoryRuleCandidates().map((row) =>
        starterBudgetRuleOfferedKey(row.flow, row.payeeContains),
      ),
    );
    const plan = planStarterBudgetRules({
      mode: "bank_ingest",
      accounts: [],
      offered,
      existingRules: [],
    });
    expect(plan.toInsert.some((row) => row.payeeContains === "rewe")).toBe(
      false,
    );
  });
});
