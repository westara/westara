import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";
import { readBridgePageSources } from "@/lib/captain/bridge/bridge-page-sources-test-helpers";
import { bridgeLiveAumSplitFromBook } from "@/lib/captain/bridge/family-wealth-shared";

function readUnder(rel: string): string {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}

describe("Bridge morning aggregator", () => {
  it("loads /bridge from one snapshot and does not dump unbounded actuals", () => {
    const page = readBridgePageSources();
    const aggregator = readUnder(
      "lib/captain/bridge/bridge-morning-snapshot.ts",
    );
    const cash = readUnder("lib/captain/bridge/bridge-household-cash.ts");
    const recap = readUnder("lib/captain/bridge/bridge-monthly-recap.ts");
    const cfo = readUnder("lib/captain/ai/cfo-pack.ts");
    const onboarding = readUnder(
      "lib/captain/core/family-wealth-onboarding.ts",
    );

    expect(page).toContain("loadBridgeMorningSnapshot(");
    expect(page).not.toContain("getBridgePageData(");
    expect(page).not.toContain("getBridgeHouseholdCashSnapshot(");
    expect(page).not.toContain("getBridgeMonthlyRecapSnapshot(");
    expect(page).not.toContain("getCfoPackSnapshot(");
    expect(page).not.toContain("getFamilyWealthOnboardingSnapshot(");

    expect(aggregator).not.toContain("unbounded: true");
    expect(aggregator).not.toMatch(/getBudgetTransactions\([^)]*undefined/);
    expect(aggregator).toContain("getBridgePageData(");
    expect(aggregator).toContain("getBridgePageData(userId, personFilter),");
    expect(aggregator).toContain("getCaptainProfile(userId),");
    expect(aggregator).not.toContain("observeBranch(");
    const ensureAt = aggregator.indexOf(
      "await ensureCaptainProfileForRead(userId)",
    );
    const allAt = aggregator.indexOf("] = await Promise.all([");
    expect(ensureAt).toBeGreaterThan(-1);
    expect(ensureAt).toBeLessThan(allAt);
    expect(aggregator).toContain("getLogbookRowsPaginated(");
    expect(aggregator).toContain("enrichRealized: false");
    expect(aggregator).toContain("BRIDGE_RECENT_ACTIVITY_SOURCE_LIMIT");
    expect(aggregator).toContain("buildBridgeRecentActivitySnapshot(");
    expect(aggregator).toContain("accountNameById");
    expect(aggregator).toContain("buildAccountNameByIdMap(");
    expect(aggregator).toContain("previousMonthTransactions");
    expect(aggregator).toContain(
      "const [monthlyRecap, householdMembers] = await Promise.all",
    );

    expect(cash).not.toContain('from "@/lib/captain/bridge"');
    expect(cash).not.toContain("getBridgePageData");
    expect(cash).not.toMatch(/getBudgetTransactions\([^)]*undefined/);

    expect(recap).not.toContain('from "@/lib/captain/bridge"');
    expect(recap).not.toContain("getBridgePageData");
    expect(recap).not.toMatch(/getBudgetTransactions\([^)]*undefined/);

    expect(cfo).not.toContain("getBridgePageData");
    expect(cfo).not.toMatch(/getBudgetTransactions\([^)]*undefined/);
    expect(cfo).toContain("CFO_PACK_LOOKBACK_DAYS");

    expect(onboarding).not.toContain("getBridgePageData");
    expect(onboarding).toContain("queryOnboardingAccountFlags");
  });

  it("does not call getRealizedReportData on the morning path", () => {
    const page = readBridgePageSources();
    const aggregator = readUnder(
      "lib/captain/bridge/bridge-morning-snapshot.ts",
    );
    const bridge = readUnder("lib/captain/bridge/index.ts");
    const monthWealth = readUnder(
      "lib/captain/bridge/bridge-month-wealth-change.ts",
    );
    expect(page).not.toContain("getRealizedReportData");
    expect(aggregator).not.toContain("getRealizedReportData");
    expect(bridge).not.toContain("getRealizedReportData");
    for (const name of ["getBridgePageData", "getBridgeBarStats"] as const) {
      const start = bridge.indexOf(`export async function ${name}`);
      const next = bridge.indexOf("\nexport async function ", start + 1);
      const body =
        next === -1 ? bridge.slice(start) : bridge.slice(start, next);
      const ensureAt = body.indexOf(
        "await ensureCaptainProfileForRead(userId)",
      );
      const cacheAt = body.indexOf("return unstable_cache(");
      expect(ensureAt, name).toBeGreaterThan(-1);
      expect(ensureAt, name).toBeLessThan(cacheAt);
    }
    const accounts = readUnder(
      "lib/captain/accounts/accounts-settings-query.ts",
    );
    const accountsStart = accounts.indexOf(
      "export async function getAccountsSettings",
    );
    const accountsBody = accounts.slice(accountsStart);
    const accountsEnsure = accountsBody.indexOf(
      "await ensureCaptainProfileForRead(actorUserId)",
    );
    const accountsAll = accountsBody.indexOf("await Promise.all(");
    expect(accountsEnsure).toBeGreaterThan(-1);
    expect(accountsEnsure).toBeLessThan(accountsAll);
    expect(monthWealth).not.toContain("getRealizedReportData");
    expect(monthWealth).toContain("realizedKpiFromOwnerGroups");
    expect(monthWealth).toContain("loadPositionEventGroupsFromDbForUserIds");
    expect(monthWealth).not.toContain("withHouseholdMemberDb");
  });
});

describe("L-06: live chart point uses the hero book", () => {
  it("passes the shared hero split into loadBridgeAumTape", () => {
    const aggregator = readUnder(
      "lib/captain/bridge/bridge-morning-snapshot.ts",
    );
    const call = aggregator.slice(aggregator.indexOf("loadBridgeAumTape("));
    expect(call).toContain("...bridgeLiveAumSplitFromBook(bridge),");
    expect(aggregator).not.toContain(
      "bridge.treasury.btcValue + bridge.treasury.equitiesValue",
    );
    expect(call.indexOf("illiquidNet: bridge.illiquidNet")).toBeGreaterThan(-1);
  });

  it("hero and Heute read the same helpers on the page", () => {
    const page = readBridgePageSources();
    expect(page).toContain("bridgeInvestedAum(data.treasury)");
    expect(page).toContain("bridgeHeroDayChangePct(data, heroTotal)");
    expect(page).toContain("dayChangePct: showBookDay ? heroDayPct : null");
    expect(page).toContain("bridgeHeroDayChangePct(data, fullBookWealth)");
    expect(page).not.toContain(
      "dayChangePct: showBookDay ? data.dayChangePct : null",
    );
  });

  it("split from a bridge payload includes Bitcoin XBT, statement funds and receivables", () => {
    // Bridge payload shape: totalWealth = market + illiquid + receivable + statement.
    const bridge = {
      totalWealth: 66_420 + 250_000 + 1_500 + 7_400,
      illiquidNet: 250_000,
      treasury: {
        cashValue: 20_000,
        btcValue: 10_000,
        xbtValue: 420,
        equitiesValue: 36_000,
      },
    };
    const split = bridgeLiveAumSplitFromBook(bridge);
    expect(split.investedAum).toBe(46_420);
    expect(split.bookAum).toBe(66_420 + 1_500 + 7_400);
    expect(split.bookAum + bridge.illiquidNet).toBe(bridge.totalWealth);
  });
});
