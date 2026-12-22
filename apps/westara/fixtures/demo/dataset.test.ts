import { FEATURE_KEYS } from "@captain/entitlements-shared";
import { describe, expect, it } from "vitest";

import {
  type AccountsNetWorthRingRow,
  accountsOverviewNetWorth,
  buildAccountsNetWorthRing,
} from "@/lib/captain/accounts/accounts-net-worth-ring-shared";
import { accountListDisplayValue } from "@/lib/captain/accounts/accounts-settings-shared";
import { illiquidInventoryStripStats } from "@/lib/captain/accounts/illiquid-net-shared";
import { withLoanListValue } from "@/lib/captain/accounts/loan-list-shared";
import { accountTypeEnum, transactionTypeEnum } from "@/lib/db/domain-schema";
import { CAPTAIN_LOCALES } from "@/lib/i18n/config";

import { BANK_CONNECT_MODE, connectFinapiSandbox } from "./bank-connect";
import { buildDemoDataset } from "./build-dataset";
import {
  ACCOUNT_TYPE_SCENARIO,
  FEATURE_SCENARIO,
  TRANSACTION_TYPE_SCENARIO,
} from "./coverage";
import { expandDemoCredits, sumDemoCredits } from "./credits";
import { demoId } from "./ids";
import { DEMO_SCENARIO_IDS, type DemoDataset } from "./types";
import { buildDemoImportWorkbook } from "./workbook";

const FAMILY_HOME_FIXTURE_SLUGS = new Set([
  "home-immobilie",
  "kredit-immobilie",
  "loan-standalone",
  "loan-inactive",
]);

describe("demo dataset", () => {
  const dataset = buildDemoDataset();

  it("fails coverage when a feature key has no scenario", () => {
    expect(Object.keys(FEATURE_SCENARIO).sort()).toEqual(
      [...FEATURE_KEYS].sort(),
    );
    for (const key of FEATURE_KEYS) {
      const scenario = FEATURE_SCENARIO[key];
      expect(scenario, key).toBeTruthy();
      expect(DEMO_SCENARIO_IDS).toContain(scenario);
    }
  });

  it("fails coverage when an account type or transaction type has no scenario", () => {
    for (const value of accountTypeEnum.enumValues) {
      expect(value in ACCOUNT_TYPE_SCENARIO, value).toBe(true);
      expect(
        dataset.accounts.some((row) => row.accountType === value),
        value,
      ).toBe(true);
    }
    for (const value of transactionTypeEnum.enumValues) {
      expect(value in TRANSACTION_TYPE_SCENARIO, value).toBe(true);
      expect(
        dataset.transactions.some((row) => row.transactionType === value),
        value,
      ).toBe(true);
    }
  });

  it("covers all 11 locales, 6 households, and 18 scenarios", () => {
    expect(dataset.households).toHaveLength(6);
    expect(DEMO_SCENARIO_IDS).toHaveLength(18);
    for (const locale of CAPTAIN_LOCALES) {
      expect(
        dataset.users.some((row) => row.locale === locale),
        locale,
      ).toBe(true);
    }
    const family = dataset.users.filter((row) => row.householdId === "family");
    expect(family).toHaveLength(6);
    expect(dataset.invites.map((row) => row.email)).toEqual([
      "demo-family-pending@example.com",
    ]);
    expect(dataset.users.some((row) => row.email.includes("pending"))).toBe(
      false,
    );
  });

  it("hits KI 0, 200, and 300 and the AI-off reason token", () => {
    expect(sumDemoCredits(dataset, "empty-free", "current")).toBe(0);
    expect(sumDemoCredits(dataset, "solo-paid", "current")).toBe(200);
    expect(sumDemoCredits(dataset, "family", "current")).toBe(300);
    expect(sumDemoCredits(dataset, "edge-ai-off", "current")).toBe(0);
    expect(sumDemoCredits(dataset, "edge-ai-off", "previous")).toBe(300);
    const expanded = expandDemoCredits(dataset);
    expect(expanded).toHaveLength(200 + 300 + 300);
    expect(expanded.every((row) => row.billedCredits === 1)).toBe(true);
    const edge = dataset.households.find((row) => row.id === "edge-ai-off");
    expect(edge?.aiAutoDisabled).toBe(true);
    expect(edge?.compedNote).toBe("demo");
  });

  it("keeps 2FA states, the bidi probe, and quote states on the book", () => {
    const totp = Object.fromEntries(
      dataset.users
        .filter((row) => row.role === "owner")
        .map((row) => [row.householdId, row.totp]),
    );
    expect(totp).toMatchObject({
      "empty-free": "off",
      "solo-trial": "pending",
      "solo-paid": "on",
    });
    const valuable = dataset.accounts.find(
      (row) => row.accountType === "valuable",
    );
    expect(valuable?.name).toContain("עברית");
    expect(valuable?.name).toContain("العربية");
    expect(valuable?.yourValue).toBe("999999999.99");
    expect(valuable?.includeInTotal).toBe(false);
    const quotes = new Set(dataset.holdings.map((row) => row.quote));
    expect(quotes).toEqual(new Set(["fresh", "stale", "missing", "delisted"]));
    const toi = dataset.holdings.find((row) => row.symbol === "TOI");
    expect(toi?.pricingTicker).toBe("60D.F");
  });

  it("uses deterministic ids and fixture secrets only", () => {
    expect(demoId("user:demo-empty@example.com")).toBe(dataset.users[0]?.id);
    expect(buildDemoDataset().users[0]?.id).toBe(dataset.users[0]?.id);
    const blob = JSON.stringify(dataset);
    expect(blob).not.toMatch(/sk_live_|sk_test_|zpub|xpub/i);
    expect(blob).not.toMatch(/"iban":"[^"]+"/i);
    expect(blob).toContain("demo-rejected-key");
    expect(
      dataset.accounts.every(
        (row) => row.ibanLast4 === "0000" || row.ibanLast4 === null,
      ),
    ).toBe(true);
  });

  it("matches Overview net worth for the family home, Kredit, and loans", () => {
    const moduleEnabled =
      dataset.households.find((row) => row.id === "family")?.illiquidEnabled ===
      true;
    const rows = familyRingRows(dataset);
    const beforeRows = familyRingRows(
      dataset,
      new Set(
        dataset.accounts
          .filter(
            (row) =>
              row.householdId === "family" &&
              !FAMILY_HOME_FIXTURE_SLUGS.has(row.slug),
          )
          .map((row) => row.slug),
      ),
    );
    const overview = accountsOverviewNetWorth({ rows, moduleEnabled });
    const ring = buildAccountsNetWorthRing(rows, { moduleEnabled });
    const before = accountsOverviewNetWorth({
      rows: beforeRows,
      moduleEnabled,
    });
    const expected = dataset.expectedTotals;

    expect(ring.total).toBe(overview.total);
    expect(before.total).toBe(expected.netWorthBefore);
    expect(overview.total).toBe(expected.netWorth);
    expect(overview.total - before.total).toBe(expected.netWorthDelta);
    expect(expected.netWorthDelta).toBe(180_000);

    const home = dataset.accounts.find((row) => row.slug === "home-immobilie");
    const kredit = dataset.accounts.find(
      (row) => row.slug === "kredit-immobilie",
    );
    const standalone = dataset.accounts.find(
      (row) => row.slug === "loan-standalone",
    );
    const inactive = dataset.accounts.find(
      (row) => row.slug === "loan-inactive",
    );
    expect(home?.accountType).toBe("home");
    expect(home?.yourValue).toBe("500000.00");
    expect(home?.includeInTotal).toBe(true);
    expect(home?.linkedLoanSlug).toBe("kredit-immobilie");
    expect(home?.isActive).toBe(true);
    expect(kredit?.accountType).toBe("loan");
    expect(Number(kredit?.remainingPrincipal)).toBe(expected.restschuld);
    expect(Number(standalone?.remainingPrincipal)).toBe(expected.debts);
    expect(standalone?.isActive).toBe(true);
    expect(standalone?.linkedLoanSlug).toBeNull();
    expect(inactive?.isActive).toBe(false);
    expect(Number(inactive?.remainingPrincipal)).toBe(15_000);

    const property = illiquidInventoryStripStats({
      rows: familyRingRows(
        dataset,
        new Set(["home-immobilie", "kredit-immobilie"]),
      ),
      moduleEnabled,
    });
    expect(property.includedNet).toBe(expected.propertyNet);
    expect(property.includedNet).toBe(200_000);
    expect(ring.debts).toBe(-expected.debts);
    expect(overview.loanObligation).toBe(-expected.debts);
    expect(overview.absorbedLoanIds.has(kredit?.id ?? "")).toBe(true);
    expect(overview.absorbedLoanIds.has(standalone?.id ?? "")).toBe(false);

    const withoutInactive = rows.filter((row) => row.id !== inactive?.id);
    expect(
      accountsOverviewNetWorth({ rows: withoutInactive, moduleEnabled }).total,
    ).toBe(overview.total);
    expect(
      buildAccountsNetWorthRing(withoutInactive, { moduleEnabled }).total,
    ).toBe(ring.total);
    const debts = ring.groups.find((group) => group.group === "debts");
    expect(debts?.count).toBe(1);
    expect(debts?.net).toBe(-20_000);
  });

  it("keeps Quality's cash, home, and loan case on the shared book", () => {
    const cash = {
      id: "cash",
      accountType: "bank_cash",
      totalValue: 100_000,
      isActive: true,
    };
    const home = {
      id: "home",
      accountType: "home",
      totalValue: 500_000,
      yourValue: 500_000,
      includeInTotal: true,
      linkedLoanAccountId: "loan",
      isActive: true,
    };
    const loan = {
      id: "loan",
      accountType: "loan",
      totalValue: -300_000,
      remainingPrincipal: 300_000,
      loanBalanceKnown: true,
      isActive: true,
    };
    const active = {
      id: "standalone",
      accountType: "loan",
      totalValue: -20_000,
      remainingPrincipal: 20_000,
      loanBalanceKnown: true,
      isActive: true,
    };
    const inactive = {
      id: "inactive",
      accountType: "loan",
      totalValue: -15_000,
      remainingPrincipal: 15_000,
      loanBalanceKnown: true,
      isActive: false,
    };
    const book = (rows: readonly AccountsNetWorthRingRow[]) => {
      const overview = accountsOverviewNetWorth({
        rows,
        moduleEnabled: true,
      });
      const ring = buildAccountsNetWorthRing(rows, { moduleEnabled: true });
      expect(ring.total).toBe(overview.total);
      return { overview, ring };
    };

    const linked = book([cash, home, loan]);
    expect(
      illiquidInventoryStripStats({
        rows: [home, loan],
        moduleEnabled: true,
      }).includedNet,
    ).toBe(200_000);
    expect(linked.ring.total).toBe(300_000);
    expect(linked.ring.debts).toBe(0);

    const withActive = book([cash, home, loan, active]);
    expect(withActive.ring.total).toBe(280_000);
    expect(withActive.ring.debts).toBe(-20_000);

    const withInactive = book([cash, home, loan, active, inactive]);
    expect(withInactive.ring.total).toBe(280_000);
    expect(withInactive.overview.total).toBe(withActive.overview.total);
    expect(withInactive.ring.debts).toBe(-20_000);
  });

  it("builds an import workbook and leaves finAPI unwired", () => {
    const book = buildDemoImportWorkbook(dataset);
    expect(book.schema).toBe("westara.import");
    expect(JSON.stringify(book)).not.toContain("price_cache");
    expect(
      book.sheets.Holdings.some((row) => row.PricingTicker === "60D.F"),
    ).toBe(true);
    expect(BANK_CONNECT_MODE).toBe("fixture");
    expect(() => connectFinapiSandbox()).toThrow("FINAPI_SANDBOX_NOT_WIRED");
  });
});

/** Konten rows for the family book: list Wert, then signed Restschuld. */
function familyRingRows(
  dataset: DemoDataset,
  slugs?: ReadonlySet<string>,
): Array<AccountsNetWorthRingRow & { id: string }> {
  const familyAccounts = dataset.accounts.filter(
    (row) => row.householdId === "family",
  );
  const idBySlug = new Map(familyAccounts.map((row) => [row.slug, row.id]));
  const selected = slugs
    ? familyAccounts.filter((row) => slugs.has(row.slug))
    : familyAccounts;

  return selected.map((account) => {
    const holdings = dataset.holdings.filter(
      (row) => row.householdId === "family" && row.accountSlug === account.slug,
    );
    let holdingsValue = 0;
    for (const holding of holdings) {
      if (holding.lastPrice == null) continue;
      holdingsValue += Number(holding.quantity) * Number(holding.lastPrice);
    }
    const actuals = dataset.actuals.filter(
      (row) => row.householdId === "family" && row.accountSlug === account.slug,
    );
    let actualsNet = 0;
    for (const actual of actuals) {
      const amount = Number(actual.amount);
      actualsNet += actual.flow === "income" ? amount : -amount;
    }
    const hasBankLink = dataset.ais.some(
      (row) =>
        row.householdId === "family" &&
        row.accountSlug === account.slug &&
        row.status !== "revoked",
    );
    const display = accountListDisplayValue({
      accountType: account.accountType,
      holdingsValue,
      positionCount: holdings.length,
      actualsNet,
      actualsCount: actuals.length,
      hasBankLink,
      remainingPrincipal: account.remainingPrincipal,
      yourValue: account.yourValue,
    });
    const remoteKind =
      dataset.ais.find(
        (row) =>
          row.householdId === "family" && row.accountSlug === account.slug,
      )?.remoteKind ?? null;
    return withLoanListValue({
      id: account.id,
      accountType: account.accountType,
      totalValue: display,
      isActive: account.isActive,
      includeInTotal: account.includeInTotal,
      yourValue: account.yourValue,
      yourValueBase:
        account.yourValue == null ? null : Number(account.yourValue),
      linkedLoanAccountId: account.linkedLoanSlug
        ? (idBySlug.get(account.linkedLoanSlug) ?? null)
        : null,
      remainingPrincipal: account.remainingPrincipal,
      remainingPrincipalBase:
        account.remainingPrincipal == null
          ? null
          : Number(account.remainingPrincipal),
      positionCount: holdings.length,
      cashValue: 0,
      btcValue: 0,
      equitiesValue: holdingsValue,
      aisRemoteKind: remoteKind,
    });
  });
}
