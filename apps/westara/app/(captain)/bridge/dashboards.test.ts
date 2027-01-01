import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Übersicht is the sidebar heading and the first phone tab; `/bridge`
 * opens one of its two dashboards (2026-12-21). Nothing the old
 * page carried may get lost: setup, notices, empty states and hints now
 * sit on both dashboards, in the order Übersicht showed them.
 */
const dir = path.join(process.cwd(), "app/(captain)/bridge");
const read = (rel: string) => readFileSync(path.join(dir, rel), "utf8");
const readApp = (rel: string) =>
  readFileSync(path.join(process.cwd(), rel), "utf8");
const home = read("page.tsx");
const wealth = read("wealth/page.tsx");
const household = read("household/page.tsx");
const sections = readApp("components/captain/bridge/bridge-home-sections.tsx");

function order(src: string, markers: string[]): number[] {
  return markers.map((marker) => {
    const at = src.indexOf(marker);
    expect(at, marker).toBeGreaterThan(-1);
    return at;
  });
}

function expectInOrder(src: string, markers: string[]) {
  const at = order(src, markers);
  expect([...at].sort((a, b) => a - b)).toEqual(at);
}

describe("/bridge opens a dashboard", () => {
  it("only redirects, keeping the query", () => {
    expect(home).toContain("redirect(bridgeHomeHref(dashboard, params))");
    expect(home).not.toContain("loadBridgePageModel");
    expect(home).toContain("BRIDGE_HOME_PIN_COOKIE");
    expect(home).toContain("BRIDGE_HOME_LAST_COOKIE");
  });

  it("each dashboard remembers itself as the last one opened", () => {
    expect(wealth).toContain('<BridgeHomeMemory dashboard="wealth" />');
    expect(household).toContain('<BridgeHomeMemory dashboard="household" />');
  });
});

describe("both dashboards carry Übersicht's setup, in its order", () => {
  it("first net worth, checklist, signals, live moment", () => {
    expectInOrder(sections, [
      "<FirstNetWorthProgressCard",
      "<BridgeHomeSetup",
      "previewRows={wealthPreviewRows({",
      "<FamilyWealthLiveMoment",
      "<BridgeActivationChromeGate",
      "<FamilyWealthHouseholdOverview",
      "<FleetEmptyState",
    ]);
  });

  it("Einrichten, the cards to come and the signals are one block", () => {
    expectInOrder(sections, [
      "export async function BridgeHomeSetup",
      "previewRows.length > 0 ? (",
      "<BridgePreviewCards",
      "<BridgeActivationChecklistGate",
      "<BridgeSignalsPanel",
      "export function BridgeHomeOnboarding",
    ]);
  });

  it("keeps the empty-chrome gate and the investment empty state rule", () => {
    expect(sections).toContain("hideEmptyChrome={m.hideEmptyChromeCandidate}");
    expect(sections).toMatch(
      /investmentSteps &&\s*m\.showWealthChapter &&\s*m\.showInvestmentChrome &&\s*!m\.data\.hasFleetData/,
    );
  });

  it("keeps Haushalt's overview on Haushalt, not on Vermögen (2026-12-22)", () => {
    expect(sections).toMatch(
      /showOverview =\s*!investmentSteps &&\s*m\.showHouseholdOverview/,
    );
  });

  for (const [name, src, steps] of [
    [
      "Vermögen",
      wealth,
      [
        "<BridgeHomeOnboarding m={m} />",
        "<BridgeHomeFirstSteps m={m} investmentSteps />",
      ],
    ],
    [
      // Einrichten below the contracts it found, above the month.
      "Haushalt",
      household,
      [
        "<BridgeHomeOnboarding",
        "<BridgeHomeFirstSteps m={m} investmentSteps={false} />",
        "<BridgeContractsFoundNotice",
        "<BridgeHomeSetup",
        "<BridgeCashflowOverview",
      ],
    ],
  ] as const) {
    it(`${name}: first steps, then the dashboard, then the AI footer`, () => {
      expectInOrder(src, [
        "<SplashDataMilestone />",
        "<BridgeMorningStoryProvider",
        "<BridgeDashboardSwitch",
        ...steps,
        "</CaptainMotionStagger>",
        "<BridgeStreamInsightsFooter",
      ]);
      // The greeting is the big line; the dashboard's name labels it.
      expect(src).toContain("title={m.greeting.title}");
      expect(src).toMatch(
        /eyebrow=\{m\.tNav\("items\.(wealth|household)Dashboard"\)\}/,
      );
      expect(src).toContain("bridge-dashboard-greeting");
    });
  }

  it("an empty dashboard previews its cards and drops the pillar count (2026-12-25)", () => {
    expect(household).toContain("previewRows={householdPreviewRows({");
    // Each dashboard opens the step that fills it.
    expect(household).toContain('leadStep="fetch-activity"');
    expect(sections).toContain('leadStep="setup-accounts"');
    expect(sections).toContain("emptyDashboard={previewRows.length > 0}");
    const signals = readApp(
      "components/captain/bridge/bridge-signals-panel.tsx",
    );
    expect(signals).toMatch(
      /if \(emptyDashboard\) return null;[\s\S]*<BridgeSetupEmptyNudge[\s\S]*<BridgeTrackingCompleteness/,
    );
  });

  it("the first total is marked in the wealth card; the notes ask comes last", () => {
    expectInOrder(wealth, [
      "<BridgeHeroLiveGold",
      "<FirstNetWorthMoment",
      "<BridgeNotesSlot />",
      "</CaptainMotionStagger>",
    ]);
    expectInOrder(household, [
      "bridge-household-bottom",
      "<BridgeNotesSlot />",
      "</CaptainMotionStagger>",
    ]);
  });

  it("every hint has a dashboard: allocation on Vermögen, the rest on Haushalt", () => {
    const anchors = readApp(
      "lib/captain/bridge/bridge-page-overview-insights.ts",
    );
    const pushed = [...anchors.matchAll(/availableAnchors\.push\("(\w+)"\)/g)]
      .map((match) => match[1])
      .sort();
    expect(pushed).toEqual(["allocation", "cashflow", "contracts"]);
    expect(wealth).toContain('anchors={["allocation"]}');
    expect(household).toContain("anchors={insightLineAnchors}");
    const model = readApp("lib/captain/bridge/bridge-page-model.ts");
    expect(model).toMatch(/anchor === "cashflow" \|\| anchor === "contracts"/);
  });
});

describe("the dashboards carry every module the page stacked", () => {
  it("Vermögen: hero, range chart, Konten, Allokation, trades, Finanzierung", () => {
    for (const marker of [
      "<BridgeHeroLiveGold",
      "<BridgeNetWorthTrendStrip",
      "<BridgeStreamAccountCard",
      "<BridgeCharts",
      "<BridgeMonthWealthCard",
      "<BridgeStreamCashNegativeHint",
      'variant="trades"',
      "<BridgeLoanRepaidCard",
      "<MarketFreshnessMeta",
    ]) {
      expect(wealth, marker).toContain(marker);
    }
  });

  it("Haushalt: cashflow with bookings and fact lines, goals, wallet, preview", () => {
    for (const marker of [
      "<BridgeCashflowOverview",
      "anchors={insightLineAnchors}",
      'variant="bookings"',
      "<BridgeStreamGoals",
      "<BridgeCashCard",
      "householdPreviewRows(",
    ]) {
      expect(household, marker).toContain(marker);
    }
  });

  it("Haushalt answers first, then Kategorien beside „Monat im Blick“ (mockup E)", () => {
    const overview = readApp(
      "components/captain/bridge/bridge-cashflow-overview.tsx",
    );
    expect(household).toContain("bridge-chapter--split");
    // ① The answer: Saldo, in and out, the plan gauge in the hero.
    expect(overview).toContain("<BridgeHouseholdHero");
    expect(overview).toContain("gauge={planGauge}");
    // ② Kategorien, each row opening its bookings; ③ the month's facts.
    expect(overview).toContain("<BridgeCategoryPlanCard");
    expect(overview).toContain("rowHref={categoryHref}");
    expect(overview).toContain("data-bridge-month-glance");
    for (const key of ["savings", "runway", "contracts", "next"]) {
      expect(overview).toContain(`key: "${key}"`);
    }
    expect(overview).toContain("charts.monthGlanceNextDebit");
    // ④ Sparziele as ring rows beside the chart; ⑤ cash beside bookings.
    expect(household).toContain("sideSlot={besideChart}");
    expect(household).toContain("const besideChart = bookings ?? goals;");
    expect(household).toContain('variant="card"');
  });

  it("Haushalt follows the household chapter's focus gate", () => {
    expect(household).toMatch(
      /if \(!showHouseholdChrome\) \{\s*redirect\(bridgeHomeHref\("wealth", personQuery\)\);/,
    );
  });

  it("each dashboard reads the one shared model", () => {
    for (const src of [wealth, household]) {
      expect(src).toMatch(/loadBridgePageModel\(\{\s*userId,\s*person/);
    }
  });

  it("only the page that renders goals or loan sheets loads them", () => {
    expect(wealth).toContain("include: { loanTips: true, settlement: true }");
    expect(household).toContain(
      "include: { goals: true, contractNext: true, cfoPack: true }",
    );
    const model = readApp("lib/captain/bridge/bridge-page-model.ts");
    expect(model).toContain("if (!include.goals) return [];");
    expect(model).toContain("if (!include.loanTips) {");
  });

  it("each dashboard skips the other's morning reads (2026-12-22)", () => {
    // Vermögen draws the settlement hint and cash move; Haushalt the CFO pack.
    expect(wealth).not.toContain("cfoPack");
    expect(household).not.toMatch(/pendingSettlement|cashSnapshotMove/);
    const model = readApp("lib/captain/bridge/bridge-page-model.ts");
    expect(model).toMatch(
      /loadBridgeMorningSnapshot\(userId, personFilter, copy, \{\s*settlement: include\.settlement,\s*cfoPack: include\.cfoPack,\s*\}\)/,
    );
    // The snapshot export (both dashboards' download) reads neither.
    const exportAt = model.indexOf("const householdSnapshotExport = {");
    const exportEnd = model.indexOf("const snapshotAction");
    const exported = model.slice(exportAt, exportEnd);
    expect(exportAt).toBeGreaterThan(-1);
    expect(exported).not.toMatch(
      /pendingSettlement|cashSnapshotMove|cfoPack|savingsAccounts/,
    );
  });

  it("Haushalt paints before the next contract's name (2026-12-22)", () => {
    const model = readApp("lib/captain/bridge/bridge-page-model.ts");
    expect(model).not.toContain("await contractNextNamePromise");
    expect(model).toMatch(/\n {4}contractNextNamePromise,\n {2}\};/);
    expect(household).toContain("contractNextName={m.contractNextNamePromise}");
  });
});

describe("the dashboards stay quiet at the top", () => {
  it("no line about the other dashboard under the title (2026-12-21)", () => {
    for (const src of [wealth, household]) {
      expect(src).not.toContain("BridgeDashboardCrosslink");
    }
  });

  it("the phone switch only where both dashboards exist", () => {
    for (const src of [wealth, household]) {
      expect(src).toContain("showSwitch = hasBothBridgeDashboards(focus)");
      expect(src).toMatch(/\{showSwitch \? \(\s*<BridgeDashboardSwitch/);
    }
  });

  it("Vermögen sends household focus to Haushalt before it loads", () => {
    const leaves = wealth.indexOf('redirect(bridgeHomeHref("household"');
    expect(leaves).toBeGreaterThan(-1);
    expect(leaves).toBeLessThan(wealth.indexOf("await loadBridgePageModel("));
    expect(household).toMatch(
      /wealthHref=\{\s*showSwitch \? bridgeHomeHref\("wealth", personQuery\) : null/,
    );
  });
});
