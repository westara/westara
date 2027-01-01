import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";
import { readBridgePageSources } from "@/lib/captain/bridge/bridge-page-sources-test-helpers";

const source = readFileSync(
  path.join(process.cwd(), "components/captain/kpi-card.tsx"),
  "utf8",
);

describe("KpiCard labelHelp", () => {
  it("can be a link without baking in a corner jump arrow", () => {
    expect(source).not.toContain("ArrowUpRight");
    expect(source).not.toContain("ArrowDownRight");
    expect(source).toContain('from "next/link"');
    expect(source).toMatch(/\bhref\?:/);
    expect(source).toContain("hintOutsideLink");
    expect(source).toContain("bridge-cashflow-stretch-link");
    expect(source).not.toContain("linkAria");
    expect(source).not.toContain("fleet-kpi--linked");
  });

  it("can become a button for Actuals Rein/Raus without a route href", () => {
    expect(source).toContain("onClick?: () => void");
    expect(source).toContain('type="button"');
    expect(source).toContain("actionAriaLabel");
    expect(source).toContain("aria-describedby");
    expect(source).not.toContain("aria-label={actionAriaLabel}");
  });

  it("opens KPI ⓘ via Popover infotip so touch can reach the copy", () => {
    expect(source).toContain("CaptainHelpInfotip");
    expect(source).toContain("labelHelp");
    expect(source).not.toContain("@/components/ui/tooltip");
    expect(source).not.toMatch(/TooltipTrigger/);
  });

  it("keeps a 44px touch target on the KPI help trigger", () => {
    expect(source).toContain("size-11 captain-touch");
  });

  it("does not lock phone decision money in an h-7 truncated slot", () => {
    expect(source).not.toMatch(/fleet-kpi-value--bridge[^"\n]*\bh-7\b/);
    expect(source).toContain("md:truncate");
    expect(source).toContain("min-h-8");
    expect(source).toContain("break-normal");
    expect(source).not.toContain("break-words");
  });

  it("does not force dreiecke onto currency — % keeps the default triangle", () => {
    expect(source).not.toContain('signMark="triangle"');
  });

  it("keeps the value slot a div so a spark can share the amount baseline", () => {
    expect(source).not.toMatch(
      /<p\s+className=\{cn\(\s*"relative z-\[2\] fleet-kpi-value/,
    );
    expect(source).toContain('typeof value === "string"');
  });

  it("renders formatted KPI money through FormattedAmount", () => {
    expect(source).toContain('from "@/components/ui/formatted-amount"');
    expect(source).toContain("surface={amountSurface}");
    expect(source).toContain("FormattedNumericText");
    const amount = readFileSync(
      path.join(process.cwd(), "components/ui/formatted-amount.tsx"),
      "utf8",
    );
    expect(amount).toContain("splitNumericText(text)");
    expect(amount).toContain("NumericPartsVisual");
  });

  it("does not paint the whole value slot Geist Mono — mixed words stay Inter", () => {
    expect(source).toContain("fleet-kpi-value min-w-0 font-semibold");
    expect(source).not.toMatch(
      /fleet-kpi-value min-w-0 font-mono font-semibold tabular-nums tracking-tight/,
    );
    expect(source).toContain("captain-amount-copy");
    const amount = readFileSync(
      path.join(process.cwd(), "components/ui/formatted-amount.tsx"),
      "utf8",
    );
    expect(amount).toContain('className="captain-amount-copy"');
  });

  it("wraps phone KPI hints instead of ellipsis", () => {
    expect(source).toMatch(
      /captain-type-meta min-w-0 text-pretty text-muted-foreground md:truncate/,
    );
  });

  it("wraps phone KPI labels instead of a one-line h-4 ellipsis", () => {
    expect(source).not.toMatch(
      /captain-type-label min-w-0 flex-1 truncate leading-4/,
    );
    expect(source).toContain("md:h-4");
    expect(source).toMatch(/text-pretty leading-snug/);
  });

  it("hides cash as-of chrome on phone so treasury tiles share a caption band", () => {
    expect(source).toContain('isBridge && "max-md:hidden"');
  });

  it("keeps a generic bridge value slot", () => {
    expect(source).toContain("fleet-kpi-body");
    expect(source).toContain("mt-1.5 md:min-h-8 md:flex-none md:justify-start");
    expect(source).not.toContain("flex-1 justify-center");
    expect(source).toContain("fleet-kpi--bridge px-4 py-3.5");
    expect(source).not.toContain("px-3.5 py-3");
  });

  it("uses default density on phone and keeps the bridge caption band on md+", () => {
    expect(source).toContain("fleet-kpi-label-band");
    expect(source).toContain("isBridge || hint || footer");
    expect(source).toContain("md:min-h-[2.5rem]");
    expect(source).toContain('isBridge && !hint && !footer && "max-md:hidden"');
    expect(source).toContain("Phone (≤767px) uses default");
    const css = readFileSync(
      path.join(process.cwd(), "app/globals.css"),
      "utf8",
    );
    expect(css).toContain(".fleet-kpi--bridge .fleet-kpi-label-band");
    expect(css).not.toContain("min-height: 2lh");
    expect(css).toMatch(
      /@media \(min-width: 640px\) and \(max-width: 767px\)[\s\S]*?\.fleet-kpi-value--bridge\s*\{[\s\S]*?font-size:\s*1\.5rem/,
    );
  });

  it("Haushalt reads in mockup E order: answer, Kategorien | Monat im Blick, Saldo | goals", () => {
    const overview = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/bridge/bridge-cashflow-overview.tsx",
      ),
      "utf8",
    );
    expect(overview).toContain("bridge-cashflow-spark-cell");
    expect(overview).toContain("hideTrailingNet");
    expect(overview).toContain("hideLabel");
    expect(overview).toContain("bridge-cashflow-trend--tile");
    expect(overview).not.toContain("bridge-cashflow-trend-kpi");
    expect(overview).toContain("charts.cashflowTrendTitle");
    expect(overview).not.toMatch(/justify-center/);
    // No Top-Ausgabe; Kategorien carries it. No three figure tiles either:
    // the hero is the one big number (2026-12-21).
    expect(overview).not.toContain("CfoPackTopSpendCard");
    expect(overview).not.toContain("<KpiCard");
    const body = overview.slice(
      overview.indexOf('className="bridge-cashflow-body bridge-hh"'),
    );
    const at = (needle: string) => {
      const index = body.indexOf(needle);
      expect(index, needle).toBeGreaterThan(-1);
      return index;
    };
    expect(at("<BridgeHouseholdHero")).toBeLessThan(at('data-row="where"'));
    expect(at('data-row="where"')).toBeLessThan(at('data-row="trend"'));
    const where = body.slice(at('data-row="where"'), at('data-row="trend"'));
    expect(where.indexOf("<BridgeCategoryPlanCard")).toBeLessThan(
      where.indexOf("{glanceCard}"),
    );
    const trend = body.slice(at('data-row="trend"'));
    expect(trend.indexOf("{chartCard}")).toBeLessThan(
      trend.indexOf("{sideSlot}"),
    );
    // The chart says best, weakest and average under the bars.
    expect(overview).toMatch(
      /className="bridge-cashflow-trend--tile"\s+summary/,
    );
  });

  it("gives the household one big number: Saldo; in and out as two bars", () => {
    const hero = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/bridge/bridge-household-hero.tsx",
      ),
      "utf8",
    );
    expect(hero).toContain("bridge-hh-hero__net");
    expect(hero).toContain("signed(net)");
    // Einnahmen and Ausgaben stay unsigned, as before.
    expect(hero).toContain("money(Math.abs(income))");
    expect(hero).toContain("money(Math.abs(spend))");
    expect(hero.match(/bridge-hh-hero__flow-row/g)?.length).toBeGreaterThan(0);
    const css = readFileSync(
      path.join(process.cwd(), "app/globals.css"),
      "utf8",
    );
    expect(css).toMatch(/\.bridge-hh-hero__net \{[^}]*font-size: 2\.375rem;/);
    expect(css).toMatch(
      /@media \(min-width: 768px\) \{\n {2}\.bridge-hh-hero__net \{\n {4}font-size: 2\.875rem;/,
    );
  });

  it("keeps plan status in the hero gauge only, not under Einnahmen / Ausgaben", () => {
    const overview = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/bridge/bridge-cashflow-overview.tsx",
      ),
      "utf8",
    );
    const hero = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/bridge/bridge-household-hero.tsx",
      ),
      "utf8",
    );
    // The gauge shows only with a plan.
    expect(overview).toContain(
      "planned={planGauge ? activeSnapshot.expensePlanned : null}",
    );
    expect(hero).toContain("charts.heroPlanLabel");
    expect(hero).toContain("charts.heroPlanOf(");
    expect(hero).toContain("charts.categoriesOverBy(money(plan.over))");
    expect(hero).toContain("charts.cashflowPlanRoom(money(plan.room))");
    expect(overview).not.toContain("incomePlanHint");
    expect(overview).not.toContain("spendPlanHint");
    expect(overview).not.toContain("contractsCommitted.hint");
  });

  it("keeps realized all-time as a title whisper so it does not restated Gesamt", () => {
    const kpi = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/bridge/bridge-kpi-section.tsx",
      ),
      "utf8",
    );
    expect(kpi).toContain("realizedAllTimeCaption");
    expect(kpi).toContain("title={");
    expect(kpi).not.toMatch(/footer=\{realizedFooter\}/);
    expect(kpi).not.toContain("md:inline");
  });

  it("Actuals In/Out KPIs jump to the category table with a corner arrow", () => {
    const deepDive = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/budget/budget-deep-dive.tsx",
      ),
      "utf8",
    );
    const cashflow = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/budget/budget-actuals-cashflow-section.tsx",
      ),
      "utf8",
    );
    const categoryPanel = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/budget/budget-actuals-category-panel.tsx",
      ),
      "utf8",
    );
    const jump = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/budget/budget-actuals-flow-kpi.tsx",
      ),
      "utf8",
    );
    expect(cashflow).toContain("BudgetActualsFlowKpi");
    expect(cashflow).toContain("signed(cashFlow.incomeActual)");
    expect(cashflow).toContain("accent={cashFlow.incomeActual !== 0}");
    expect(cashflow).not.toContain("money(cashFlow.incomeActual)");
    expect(cashflow).toContain("BudgetActualsGravityKpis");
    expect(deepDive).toContain("BudgetSpendAnswerHero");
    expect(deepDive).not.toContain("BudgetActualsCashflowSection");
    expect(deepDive).toContain("revealActualsBookings");
    expect(categoryPanel).toContain("BUDGET_CATEGORY_SUMMARY_ID");
    expect(jump).toContain("ArrowDownRight");
    expect(jump).not.toContain("href");
    const gravity = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/budget/budget-actuals-gravity-kpis.tsx",
      ),
      "utf8",
    );
    expect(gravity).toContain("kpiIncomeGravityLabel");
    expect(gravity).toContain("onJumpSpend");
    expect(gravity).toContain("ACTUALS_TOP_INCOME_KPI_ENABLED");
    const uiShared = readFileSync(
      path.join(process.cwd(), "lib/captain/budget/budget-ui-shared.ts"),
      "utf8",
    );
    expect(uiShared).toMatch(/ACTUALS_TOP_INCOME_KPI_ENABLED = false/);
  });

  it("makes Gesamt a display hero and month Δ a compact figure, not peer cards", () => {
    const kpi = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/bridge/bridge-kpi-section.tsx",
      ),
      "utf8",
    );
    const month = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/bridge/bridge-month-wealth-card.tsx",
      ),
      "utf8",
    );
    const css = readFileSync(
      path.join(process.cwd(), "app/globals.css"),
      "utf8",
    );
    expect(kpi).toContain("bridge-wealth-hero");
    expect(kpi).toContain("afterHero");
    expect(kpi).toContain("bridge-wealth-hero--bare");
    expect(kpi).toContain("bridge-wealth-hero__delta");
    expect(kpi).toContain("bridge-wealth-hero__driver");
    expect(kpi).toContain(
      "bridge-wealth-hero__drivers captain-type-meta captain-amount-copy",
    );
    expect(kpi).toContain("bridge-wealth-hero__drivers-sep");
    expect(css).toMatch(
      /\.bridge-wealth-hero__drivers,\s*\.bridge-wealth-hero__drivers-sep\s*\{[^}]*font-weight:\s*500/,
    );
    expect(kpi).toContain("resolveBridgeDayDriverItems");
    expect(kpi).toContain('from "next/link"');
    expect(kpi).toContain("quotedBridgeDayChange");
    expect(kpi).toContain("showDayChange");
    expect(kpi).toContain("bridge-wealth-pnl");
    expect(kpi).not.toContain("bridge-wealth-hero__positions");
    expect(kpi).toContain("bridge-wealth-hero__eye");
    expect(kpi).toContain("showAmountToggle");
    expect(kpi).toContain("wealthLabel");
    expect(kpi).toContain('surface="hero"');
    expect(css).toMatch(
      /\.captain-amount\.captain-amount--hero \.captain-amount-currency \{[^}]*font-size:\s*1em/,
    );
    expect(kpi).not.toContain("bridge-wealth-meta");
    expect(kpi).not.toContain("ExplainNumberLink");
    expect(kpi).not.toContain("bridge-hero-kpis");
    expect(month).toContain("bridge-month-wealth-lead");
    expect(month).toContain("bridge-section-label");
    expect(month).toContain("BridgeMonthWealthWaterfall");
    const waterfall = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/bridge/bridge-month-wealth-waterfall.tsx",
      ),
      "utf8",
    );
    expect(waterfall).toContain("--mix-width");
    expect(waterfall).toContain("bridge-month-wealth-mix__bar--pos");
    expect(waterfall).toContain("bridge-month-wealth-mix__bar--neg");
    expect(month).not.toContain("bridge-month-wealth-kpis");
    expect(month).not.toContain("bridge-month-wealth-figures");
    expect(css).toContain(".bridge-wealth-hero__value");
    expect(css).toContain(".bridge-month-wealth-lead");
    expect(css).toContain(".bridge-month-wealth-mix");
    expect(css).toContain("grid-template-columns: subgrid");
    expect(css).toContain(".bridge-month-wealth-mix__bar--pos");
    expect(css).toContain(".bridge-month-wealth-mix__bar--neg");
    expect(css).toContain("960ms");
    expect(css).not.toContain(".bridge-month-wealth-waterfall__plot");
    expect(kpi).toContain("bridge-wealth-pnl__value");
    expect(kpi).toContain(
      "formatSignedMoneyCompact(openPnl, baseCurrency, formatLocale)",
    );
    expect(kpi).not.toMatch(/Math\.abs\(openPnl\)/);
    expect(kpi).not.toContain("positionsMarkedHint");
    expect(kpi).not.toContain("illiquidYourValueHint");
    expect(kpi).not.toContain("hideExplainLinks");
    expect(kpi).not.toMatch(
      /bridge-wealth-pnl__value[^"]*font-semibold[^"]*tracking-tight/,
    );
    expect(month).toContain('className="md:hidden">{monthLabel}');
    expect(css).toContain(".bridge-wealth-pnl .captain-amount-punct--decimal");
  });

  it("shows Übersicht allocation pie with the list; activity is not a paired column", () => {
    const charts = [
      "components/captain/bridge/bridge-charts.tsx",
      "components/captain/bridge/bridge-allocation-donut.tsx",
    ]
      .map((rel) => readFileSync(path.join(process.cwd(), rel), "utf8"))
      .join("\n");
    const page = readBridgePageSources();
    const css = readFileSync(
      path.join(process.cwd(), "app/globals.css"),
      "utf8",
    );
    expect(charts).toContain("bridge-allocation-layout--list-first");
    expect(charts).toContain("const showDonut = true");
    expect(charts).toContain("size: 288");
    expect(charts).toContain("bridge-allocation-center");
    expect(charts).toContain("copy.charts.aumCenter");
    expect(charts).toContain("bridge-allocation-chart__ghost");
    expect(charts).toContain("donutEmpty");
    expect(css).toContain(".bridge-allocation-chart__ghost");
    expect(page).toContain("bridge-wealth-instruments");
    expect(page).toContain("shouldShowBridgeInvestmentChrome");
    expect(page).toContain("shouldShowBridgeHouseholdChrome");
    expect(page).not.toMatch(/companion=\{/);
    expect(page).toContain("bridge-chapter--wealth");
    expect(page).toContain("bridge-chapter--household");
    expect(page).toContain("BridgeRecentActivity");
    expect(page).toMatch(
      /showFullWealth \? \(\s*<div className="bridge-overview-lower">/,
    );
    const activity = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/bridge/bridge-recent-activity.tsx",
      ),
      "utf8",
    );
    expect(activity).toContain("recentTradesEmpty");
    expect(activity).toContain("bridge-recent-activity-empty");
    expect(css).toContain(".bridge-recent-activity-empty__row");
    expect(page).not.toMatch(
      /showHouseholdChrome && recentActivity[\s\S]*?className="bridge-charts"/,
    );
    expect(page).toContain("showTreasury={false}");
    expect(page).not.toContain("BridgeTreasurySection");
    expect(page).toContain("BRIDGE_MONTH_WEALTH_CARD_ON_OVERVIEW");
    const monthWealth = readFileSync(
      path.join(
        process.cwd(),
        "lib/captain/bridge/bridge-month-wealth-shared.ts",
      ),
      "utf8",
    );
    expect(monthWealth).toMatch(/BRIDGE_MONTH_WEALTH_CARD_ON_OVERVIEW = false/);
    expect(page).toContain("totalAum={heroTotal}");
    expect(page).not.toContain("totalAum={data.totalWealth}");
    expect(page).toContain("investedBridgeAllocationSlices");
    expect(page).toContain("allocationHoldingsInvested");
    expect(charts).toContain("displayedWealth ?? totalAum");
    expect(page).toMatch(
      /<BridgeDisplayedWealthProvider total=\{heroTotal\}>[\s\S]*\{allocationInstruments\}[\s\S]*<\/BridgeDisplayedWealthProvider>/,
    );
  });

  it("puts Übersicht wealth and household in the same product-card chapter shell", () => {
    const css = readFileSync(
      path.join(process.cwd(), "app/globals.css"),
      "utf8",
    );
    expect(css).toContain(".bridge-chapter--wealth,");
    expect(css).toContain(".bridge-chapter--household");
    expect(css).toContain("var(--captain-product-card-bg)");
    expect(css).toContain("var(--captain-product-card-border)");
    expect(css).not.toContain("wealth stays on the wash");
    expect(css).not.toMatch(
      /\.bridge-charts\s*>\s*\.bridge-panel\s*\{[^}]*background:\s*var\(--card\)/,
    );
    expect(css).toContain(".bridge-chapter .bridge-charts > .bridge-panel");
    expect(css).toContain(
      ".bridge-chapter--wealth > .bridge-wealth-instruments",
    );
    expect(css).toContain("border-inline-start");
    expect(css).toContain("bridge-cashflow-spark-cell");
  });

  it("replaces Übersicht sleeve sparkline cards with one weight bar", () => {
    const kpi = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/bridge/bridge-kpi-section.tsx",
      ),
      "utf8",
    );
    const treasury = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/bridge/bridge-treasury-section.tsx",
      ),
      "utf8",
    );
    expect(kpi).toContain("BridgeTreasurySection");
    expect(kpi).not.toContain("treasurySleeveSpark");
    expect(kpi).not.toContain("BridgeTreasurySleeveSpark");
    expect(treasury).toContain("bridge-wealth-sleeves");
    expect(treasury).toContain("bridge-wealth-sleeves__swatch");
    expect(treasury).toContain("bridge-wealth-sleeves__item--");
    expect(treasury).toContain("bridge-wealth-sleeves__label");
    expect(treasury).toContain("bridge-wealth-sleeves__pct");
    expect(treasury).toContain("formatPercentPoints(sleeve.pct, formatLocale)");
    expect(treasury).toContain(
      "captain-type-meta font-mono text-muted-foreground",
    );
    expect(treasury).not.toContain("KpiCard");
    expect(treasury).not.toContain("spark=");
    const morning = readFileSync(
      path.join(process.cwd(), "lib/captain/bridge/bridge-morning-snapshot.ts"),
      "utf8",
    );
    expect(morning).not.toContain("getBridgeTreasurySleeveSparks");
    const household = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/bridge/family-wealth-household-overview.tsx",
      ),
      "utf8",
    );
    expect(household).toContain(
      "envelopeAvailable != null && snapshot.hasCashLinked",
    );
    expect(household).not.toContain("cashflow == null && envelopeAvailable");
    const css = readFileSync(
      path.join(process.cwd(), "app/globals.css"),
      "utf8",
    );
    expect(css).toContain(".captain-type-meta .captain-amount-punct--decimal");
    expect(css).toContain(
      "grid-template-columns: minmax(0, 1fr) auto minmax(3.5rem, auto)",
    );
    expect(css).toContain(
      ".bridge-wealth-sleeves__figures {\n    display: contents;",
    );
  });

  it("routes household cashflow facts to Income & expenses and leaves wealth tiles glance-only", () => {
    const glanceOnly = [
      "components/captain/bridge/bridge-kpi-section.tsx",
      "components/captain/bridge/bridge-month-wealth-card.tsx",
    ];
    for (const rel of glanceOnly) {
      const src = readFileSync(path.join(process.cwd(), rel), "utf8");
      expect(src, rel).not.toMatch(/<KpiCard[\s\S]*?\bhref=/);
    }

    const overview = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/bridge/bridge-cashflow-overview.tsx",
      ),
      "utf8",
    );
    expect(overview).toContain("bridgeHouseholdActualsHref");
    expect(overview).toContain('actualsDetailHref("income")');
    expect(overview).toContain('actualsDetailHref("expense")');
    expect(overview).toContain("actualsDetailHref()");
    expect(overview).toContain("person = null");
    // Each Kategorien row opens its own bookings.
    expect(overview).toContain("rowHref={categoryHref}");
    expect(overview).toContain(': actualsDetailHref("expense", category)');
    expect(overview).toContain("netHref={actualsDetailHref()}");
    expect(overview).not.toContain("ArrowDownRight");
    const page = readBridgePageSources();
    expect(page).toContain("person={person ?? null}");

    const pack = readFileSync(
      path.join(process.cwd(), "components/captain/cfo/cfo-pack-cards.tsx"),
      "utf8",
    );
    expect(pack).toContain("GravityCompanionLinks");
    expect(pack).toContain(
      "hintOutsideLink={companionLinks != null || stack != null}",
    );
    const bridgeFacts = pack.slice(pack.indexOf('if (variant === "actuals")'));
    const savings = bridgeFacts.slice(bridgeFacts.indexOf("copy.savings"));
    expect(savings.slice(0, savings.indexOf("copy.runway"))).not.toContain(
      "href=",
    );
  });

  it("does not call formatBudgetFlowActual from Actuals tables (use flowActual)", () => {
    const surfaces = [
      "components/captain/budget/budget-transaction-row-mobile.tsx",
      "components/captain/budget/budget-category-summary-table.tsx",
      "components/captain/budget/budget-recent-activity.tsx",
      "components/captain/budget/budget-reconcile-sheet.tsx",
    ];
    for (const rel of surfaces) {
      const src = readFileSync(path.join(process.cwd(), rel), "utf8");
      expect(src, rel).not.toMatch(/\bformatBudgetFlowActual\s*\(/);
    }
  });

  it("formats Übersicht / Actuals / Budget KPI money in portfolio base, not EUR-only helpers", () => {
    const surfaces = [
      "components/captain/bridge/bridge-kpi-section.tsx",
      "components/captain/bridge/bridge-cashflow-overview.tsx",
      "components/captain/budget/budget-forecast.tsx",
      "components/captain/budget/budget-deep-dive.tsx",
      "components/captain/budget/budget-actuals-cashflow-section.tsx",
      "components/captain/fleet/fleet-status-strip.tsx",
    ];
    for (const rel of surfaces) {
      const src = readFileSync(path.join(process.cwd(), rel), "utf8");
      expect(src, rel).not.toMatch(/\bformatEur\s*\(/);
      expect(src, rel).not.toMatch(/\bformatSignedEur\s*\(/);
      expect(src, rel).not.toMatch(/\bformatSignedEurCompact\s*\(/);
    }
  });

  it("does not put glossary ⓘ on Actuals, rules analytics, or month-wealth tiles", () => {
    const surfaces = [
      "components/captain/budget/budget-deep-dive.tsx",
      "components/captain/budget/budget-actuals-cashflow-section.tsx",
      "components/captain/budget/budget-rules-analytics-panel.tsx",
      "components/captain/bridge/bridge-month-wealth-card.tsx",
    ];
    for (const rel of surfaces) {
      const src = readFileSync(path.join(process.cwd(), rel), "utf8");
      expect(src, rel).not.toMatch(/labelHelp=/);
    }
  });
});

describe("KpiCard hint wrapper", () => {
  it("never wraps element hints (block content) in a <p>", () => {
    expect(source).toContain("<div className={hintClass}>{hint}</div>");
    expect(source).not.toMatch(/<p[^>]*>\s*\{typeof hint === "string"/);
  });
});
