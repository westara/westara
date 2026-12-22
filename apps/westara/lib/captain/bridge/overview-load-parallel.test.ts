import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";
import { readBridgePageSources } from "@/lib/captain/bridge/bridge-page-sources-test-helpers";

function readUnder(rel: string): string {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}

describe("Übersicht load overlaps", () => {
  it("runs FX and month wealth together on a bridge cache miss", () => {
    const bridge = readUnder("lib/captain/bridge/index.ts");
    const start = bridge.indexOf(
      "const [fxToDisplay, monthWealth] = await Promise.all",
    );
    expect(start).toBeGreaterThan(-1);
    const slice = bridge.slice(start, start + 700);
    expect(slice).toContain("loadStoredFxToDisplay(");
    expect(slice).toContain("computeBridgeMonthWealthPair(");
    expect(slice).toContain("personFilter: filter");
    expect(bridge).toContain('["bridge-page-data-v31"]');
    expect(bridge).toContain("tags: [`bridge-page-");
  });

  it("preloads the prior month and joins the recap with household members", () => {
    const aggregator = readUnder(
      "lib/captain/bridge/bridge-morning-snapshot.ts",
    );
    expect(aggregator).toContain("previousMonthTransactions");
    expect(aggregator).toContain("isCalendarMonthClosed(");
    expect(aggregator).toContain(
      "const [monthlyRecap, householdMembers] = await Promise.all",
    );
    const join = aggregator.indexOf(
      "const [monthlyRecap, householdMembers] = await Promise.all",
    );
    const joinSlice = aggregator.slice(join, join + 500);
    expect(joinSlice).toContain("previousMonthTransactions,");
    expect(joinSlice).toContain("householdMembersPromise");
    expect(aggregator).toContain("buildBridgeRecentActivitySnapshot(");
  });

  it("streams the gold figure ahead of tips, goals, and insights", () => {
    const page = readBridgePageSources();
    const css = readUnder("app/globals.css");
    expect(page).toContain("const overviewInsightsPromise = Promise.all");
    expect(page).toContain("loadBridgePageOverviewInsights(");
    // Übersicht and its dashboards share one load (2026-12-20). The streamed
    // promises stay out of the awaited set; pages hand them to Suspense.
    const model = readUnder("lib/captain/bridge/bridge-page-model.ts");
    const awaited = model.slice(
      model.indexOf("] = await Promise.all([\n    copyPromise,"),
      model.indexOf("]).catch(g.redirectOnMissingProfile)"),
    );
    expect(awaited).toContain("morningPromise,");
    expect(awaited).not.toContain("overviewInsightsPromise");
    expect(awaited).not.toContain("loanDetailPromise");
    expect(awaited).not.toContain("savingsGoalsPromise");
    const pageFn = model.slice(
      model.indexOf("export async function loadBridgePageModel"),
    );
    expect(pageFn).not.toContain("await loadCashOverview");
    expect(pageFn).not.toContain("await isPortemonnaieEnabledForUser");
    expect(pageFn.indexOf("const accountsPromise")).toBeLessThan(
      pageFn.indexOf("portemonnaieOnPromise.then"),
    );
    // The gold hero lives on the Vermögen dashboard.
    const wealth = readUnder("app/(captain)/bridge/wealth/page.tsx");
    const heroAt = wealth.indexOf("<BridgeHeroLiveGold");
    const insightsSeedAt = wealth.indexOf("<BridgeStreamInsightsSeed");
    const accountSlotAt = wealth.indexOf("<BridgeAccountCardSlot");
    expect(insightsSeedAt).toBeGreaterThan(-1);
    expect(heroAt).toBeGreaterThan(insightsSeedAt);
    expect(accountSlotAt).toBeGreaterThan(heroAt);
    expect(page).toContain(
      'enabled={personFilter.kind === "all" && showBookDay}',
    );
    expect(css).toContain(".overview-insight-line-slot");
    expect(css).toContain(".bridge-account-card-slot");
    expect(css).toContain(".bridge-goal-monitor-slot");
    expect(css).toContain(
      ".overview-insight-line-slot:not(:has(.overview-insight-line))",
    );
    const stream = readUnder(
      "components/captain/bridge/bridge-page-stream.tsx",
    );
    const seedFn = stream.slice(
      stream.indexOf("export async function BridgeStreamInsightsSeed"),
      stream.indexOf("export async function BridgeStreamInsightLines"),
    );
    expect(seedFn).toContain("<OverviewInsightsSeed");
    const goalsFn = stream.slice(
      stream.indexOf("export async function BridgeStreamGoals"),
    );
    expect(goalsFn).toContain("<BridgeGoalMonitorSlot />");
    expect(goalsFn).not.toContain("return null");
  });

  it("memoizes onboarding status per request and not across requests", () => {
    const src = readUnder("lib/onboarding/onboarding-service.ts");
    expect(src).toContain('import { cache } from "react"');
    expect(src).toContain(
      "const readCachedOnboardingStatus = cache(_getOnboardingStatusImpl)",
    );
    expect(src).not.toMatch(/unstable_cache\s*\(/);
  });
});
