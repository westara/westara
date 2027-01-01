"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type ReactNode, useSyncExternalStore } from "react";

import { BridgeCashflowDaily } from "@/components/captain/bridge/bridge-cashflow-daily";
import {
  BridgeCashflowTrend,
  BridgeCashflowTrendWindows,
} from "@/components/captain/bridge/bridge-cashflow-trend";
import { BridgeCategoryPlanCard } from "@/components/captain/bridge/bridge-category-plan-card";
import { BridgeCategorySpendCard } from "@/components/captain/bridge/bridge-category-spend-card";
import { BridgeContractNextName } from "@/components/captain/bridge/bridge-contract-next-name";
import { BridgeEmptyMonth } from "@/components/captain/bridge/bridge-empty-month";
import { BridgeHouseholdHero } from "@/components/captain/bridge/bridge-household-hero";
import { BridgeInstrumentModeToggle } from "@/components/captain/bridge/bridge-instrument-mode-toggle";
import { BridgeOverviewPulse } from "@/components/captain/bridge/bridge-overview-pulse";
import { BridgePlanGauge } from "@/components/captain/bridge/bridge-plan-gauge";
import { BridgePrivacyDots } from "@/components/captain/bridge/bridge-privacy-figure";
import { OverviewInsightLine } from "@/components/captain/bridge/overview-insight-line";
import { CaptainHelpInfotip } from "@/components/captain/captain-help-infotip";
import {
  cfoPackGlanceTexts,
  RunwayGlance,
} from "@/components/captain/cfo/cfo-pack-cards";
import { ExplainNumberLink } from "@/components/captain/explain-number-link";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useBridgeCopy } from "@/hooks/use-bridge-copy";
import { useBridgeWealthAmountsHidden } from "@/hooks/use-bridge-wealth-privacy";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import type { CfoPackOutput } from "@/lib/captain/ai/cfo-pack-shared";
import { ACTIVATION_FETCH_HAND_HREF } from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import type { BridgeCashflowDailyPair } from "@/lib/captain/bridge/bridge-cashflow-daily-shared";
import {
  formatSpendMultipleFigure,
  resolvePlanMeterState,
  resolveSavingsRateGlance,
} from "@/lib/captain/bridge/bridge-cashflow-glance-truth-shared";
import type {
  BridgeCashflowOverviewPair,
  BridgeCashflowOverviewSnapshot,
  BridgeCashflowPeriodKey,
} from "@/lib/captain/bridge/bridge-cashflow-overview-shared";
import {
  bridgeCashflowPeriodAsOfKey,
  bridgeHouseholdActualsHref,
  readBridgeCashflowPeriodPreference,
  refineBridgeCashflowSnapshotForNow,
  resolveBridgeCashflowDefaultPeriod,
  resolveBridgeCashflowPeriod,
  subscribeBridgeCashflowPeriodPreference,
  writeBridgeCashflowPeriodPreference,
} from "@/lib/captain/bridge/bridge-cashflow-overview-shared";
import type {
  BridgeCashflowTrendPoint,
  BridgeCashflowTrendWindow,
} from "@/lib/captain/bridge/bridge-cashflow-trend-shared";
import {
  BRIDGE_CASHFLOW_TREND_WINDOW_DEFAULT,
  listBridgeCashflowChartWindows,
  readBridgeCashflowTrendWindow,
  resolveBridgeCashflowTrendWindow,
  subscribeBridgeCashflowTrendWindow,
} from "@/lib/captain/bridge/bridge-cashflow-trend-shared";
import {
  BRIDGE_CATEGORY_UNASSIGNED,
  bridgeCategorySpend,
  bridgeCategoryWatch,
} from "@/lib/captain/bridge/bridge-category-plan-shared";
import { bridgeMonthSavingsRate } from "@/lib/captain/bridge/bridge-month-savings-shared";
import { buildBridgePlanGauge } from "@/lib/captain/bridge/bridge-plan-gauge-shared";
import type { OverviewInsightsPayload } from "@/lib/captain/bridge/overview-insights-payload-shared";
import { BUDGET_TRANSACTIONS_INBOX_ID } from "@/lib/captain/budget/budget-category-summary-shared";
import { withBudgetSpendView } from "@/lib/captain/budget/budget-spend-view-shared";
import {
  formatDateDayMonth,
  formatDateDayShortMonth,
  formatPctPoints,
  formatPercentPoints,
} from "@/lib/captain/core/formatters";
import {
  calendarDatePartsInTimeZone,
  DEFAULT_CAPTAIN_TIMEZONE,
} from "@/lib/captain/profile/timezone-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { formatMessage } from "@/lib/i18n/message-format";
import { cn } from "@/lib/utils";

type BridgeCashflowOverviewProps = {
  /**
   * Preferred: current + optional previous for the whisper This · Last toggle.
   * When only a single snapshot is available, pass `pair` with previous null
   * or use the legacy `snapshot` prop.
   */
  pair?: BridgeCashflowOverviewPair | null;
  /** @deprecated Prefer `pair` — single-month snapshot without toggle. */
  snapshot?: BridgeCashflowOverviewSnapshot | null;
  className?: string;
  /**
   * Compact empty state — legacy peer-to-allocation density (rarely used now
   * that cashflow is a full-width Bridge section).
   */
  emptyDensity?: "default" | "compact";
  /** Multi-month signed saldo bars (6m · year — independent of This · Last). */
  trend?: BridgeCashflowTrendPoint[] | null;
  /**
   * Daily spend for the Monat chip. Follows This · Last.
   * Null series hides that chip.
   */
  daily?: BridgeCashflowDailyPair | null;
  /** Household cashflow helper — runway + savings 90d. Omit when empty. */
  cfoPack?: CfoPackOutput | null;
  /** Active contracts monthly — omit when gate off or none. */
  contractsCommitted?: {
    label: string;
    value: string;
    /** Quiet cadence beside the figure (`/ Monat`). */
    unit?: string | null;
    href: string;
    hint?: string;
    /** The active contract debited next („Nächste: …“), when known. */
    next?: {
      /** Last debit in portfolio base; null when unknown. */
      amount: number | null;
      dueIso: string;
    } | null;
  } | null;
  /**
   * Name of the contract debited next, streamed (2026-12-22): its read
   * takes several steps, so the row paints with amount and date and the
   * name follows in its own Suspense. Resolves null when unknown.
   */
  contractNextName?: Promise<string | null> | null;
  /** Raw Übersicht `?person=` so the booking page stays on Me / that member. */
  person?: string | null;
  /**
   * The captain has a budget plan at all. Without one the hero offers
   * „Plan anlegen“; with one, a month without expense lines (only income,
   * or a past month) does not claim there is no plan (2026-12-22).
   */
  hasBudgetPlan?: boolean;
  /** Übersicht facts: B1 lines under Saldo (cashflow) and the secondary row (contracts). */
  insights?: OverviewInsightsPayload | null;
  /**
   * Streamed B1 lines. When set, replaces `insights` so the household
   * numbers can paint before the fact read finishes.
   */
  insightSlot?: ReactNode;
  /** Recent bookings, under the Saldo chart row. */
  aside?: ReactNode;
  /** Sparziele and the Portemonnaie, beside the Saldo chart (mockup E). */
  sideSlot?: ReactNode;
};

function pairFromLegacy(
  snapshot: BridgeCashflowOverviewSnapshot,
): BridgeCashflowOverviewPair {
  return {
    current: snapshot,
    previous: null,
    defaultPeriod: "current",
    timeZone: DEFAULT_CAPTAIN_TIMEZONE,
  };
}

/**
 * Haushalt dashboard body (mockup E): the hero (Saldo, in and out, the plan
 * gauge), then Kategorien beside „Monat im Blick“, then the Saldo chart
 * beside `sideSlot` (Sparziele), then `aside` (bookings).
 * Chart chips: Monat (daily spend) · 6M · year.
 * Whisper This · Last toggle when previous month has signal.
 */
export function BridgeCashflowOverview({
  contractsCommitted = null,
  contractNextName = null,
  pair: pairProp = null,
  snapshot = null,
  person = null,
  hasBudgetPlan = false,
  insights = null,
  insightSlot = null,
  aside = null,
  sideSlot = null,
  className,
  emptyDensity = "default",
  trend = null,
  daily = null,
  cfoPack = null,
}: BridgeCashflowOverviewProps) {
  const copy = useBridgeCopy();
  const { categoryLabel } = useBudgetCopy();
  const { money, signed, formatLocale } = useFormatBaseMoney();
  const [amountsHidden, setAmountsHidden] = useBridgeWealthAmountsHidden();
  const charts = copy.charts;
  const tCommon = useTranslations("common");
  const aboutLabel = (label: string) =>
    formatMessage(tCommon.raw("aboutLabel") as string, { label });

  const pair = pairProp ?? (snapshot != null ? pairFromLegacy(snapshot) : null);

  // Preference is scoped to the current calendar month key so a new month
  // lands on This again unless the captain picked Last.
  const asOfKey = pair
    ? bridgeCashflowPeriodAsOfKey(pair.current.year, pair.current.month)
    : "";

  const storedPeriod = useSyncExternalStore(
    subscribeBridgeCashflowPeriodPreference,
    () => (asOfKey ? readBridgeCashflowPeriodPreference(asOfKey) : null),
    () => null,
  );

  // After hydration, recompute closed/open pace with the user's local clock
  // (server pair may differ near timezone day boundaries).
  const clientMounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const storedChartWindow = useSyncExternalStore(
    subscribeBridgeCashflowTrendWindow,
    readBridgeCashflowTrendWindow,
    () => BRIDGE_CASHFLOW_TREND_WINDOW_DEFAULT,
  );

  if (!pair) return null;

  const hasPrevious = pair.previous != null;
  const localNow = clientMounted ? new Date() : null;
  const defaultPeriod = localNow
    ? resolveBridgeCashflowDefaultPeriod({
        previousHasSignal: hasPrevious,
        currentHasSignal: pair.current.status === "active",
        now: localNow,
        timeZone: pair.timeZone,
      })
    : pair.defaultPeriod;
  const period = resolveBridgeCashflowPeriod({
    stored: storedPeriod,
    defaultPeriod,
    hasPrevious,
  });
  const rawSnapshot =
    period === "previous" && pair.previous != null
      ? pair.previous
      : pair.current;
  // Profile timezone for closed/open + pace (not host/browser alone).
  const activeSnapshot = localNow
    ? refineBridgeCashflowSnapshotForNow(rawSnapshot, localNow, pair.timeZone)
    : rawSnapshot;

  const onPeriodChange = (next: BridgeCashflowPeriodKey) => {
    if (next === "previous" && !hasPrevious) return;
    writeBridgeCashflowPeriodPreference(next, asOfKey);
  };

  const isEmpty = activeSnapshot.status === "empty";
  const compactEmpty = isEmpty && emptyDensity === "compact";
  const netLabel = signed(activeSnapshot.netActual);
  const planUsedPct = activeSnapshot.expenseSpentPct;
  const spentPctFigure =
    planUsedPct != null ? formatPctPoints(planUsedPct, formatLocale, 0) : null;
  const spentPctLabel =
    planUsedPct != null
      ? formatPercentPoints(planUsedPct, formatLocale, 0)
      : null;
  const planMeter =
    planUsedPct != null
      ? resolvePlanMeterState({
          spentPct: planUsedPct,
          calendarElapsedPct: activeSnapshot.calendarElapsedPct,
          monthClosed: activeSnapshot.monthClosed,
        })
      : null;
  /** Half ring of the month's plan — same gauge as the website's household book. */
  const planGauge = buildBridgePlanGauge({
    expenseActual: activeSnapshot.expenseActual,
    expensePlanned: activeSnapshot.expensePlanned,
    spendGravity: activeSnapshot.spendGravity,
    categoryActuals: activeSnapshot.categoryPlan,
  });
  const planRoomLabel =
    planGauge?.room != null
      ? charts.cashflowPlanRoom(money(planGauge.room))
      : null;
  const planPace = planMeter?.pacePct != null ? planMeter.pacePct / 100 : null;
  /** Month savings rate — „Monat im Blick“ shows it in neutral ink. */
  const monthSavings = bridgeMonthSavingsRate({
    incomeActual: activeSnapshot.incomeActual,
    expenseActual: activeSnapshot.expenseActual,
  });
  // Same bounds as the 90-day line (2026-12-22): thin income becomes „≈ n×
  // ausgegeben“, an absurd rate (0,50 € in, 900 € out) is left out.
  const monthSavingsGlance =
    monthSavings != null
      ? resolveSavingsRateGlance({
          rate: monthSavings.ratePct,
          income90: monthSavings.income,
          consumption90: monthSavings.expense,
        })
      : null;
  const monthSavingsRate =
    monthSavingsGlance?.kind === "rate" ? monthSavingsGlance.rate : null;
  const monthSavingsFigure =
    monthSavingsRate != null
      ? formatPctPoints(monthSavingsRate, formatLocale, 0)
      : null;
  const monthSavingsLabel =
    monthSavingsRate != null
      ? formatPercentPoints(monthSavingsRate, formatLocale, 0)
      : null;
  const monthSpendMultiple =
    monthSavingsGlance?.kind === "spend_multiple"
      ? charts.cashflowSpendMultiple(
          formatSpendMultipleFigure(monthSavingsGlance.multiple, formatLocale),
        )
      : null;
  const planFigure =
    spentPctLabel == null ? null : amountsHidden ? (
      <BridgePrivacyDots text={spentPctLabel} dots="•••" />
    ) : spentPctFigure != null ? (
      <RunwayGlance
        figure={spentPctFigure}
        unit="%"
        announced={spentPctLabel}
      />
    ) : (
      spentPctLabel
    );
  const asOfParts = localNow
    ? calendarDatePartsInTimeZone(pair.timeZone, localNow)
    : calendarDatePartsInTimeZone(pair.timeZone);
  const mtdAsOfIso = !activeSnapshot.monthClosed
    ? `${activeSnapshot.year}-${String(activeSnapshot.month).padStart(2, "0")}-${String(asOfParts.day).padStart(2, "0")}`
    : null;
  const mtdAsOfLabel =
    mtdAsOfIso != null
      ? charts.cashflowMtdAsOf(formatDateDayMonth(mtdAsOfIso, formatLocale))
      : null;
  const trendPoints = trend != null && trend.length >= 2 ? trend : null;
  const trendLast = trendPoints?.[trendPoints.length - 1] ?? null;
  const trendLastNetLabel = trendLast ? signed(trendLast.netActual) : null;
  const showTrend =
    trendPoints != null && trendLast != null && trendLastNetLabel != null;
  const dailySeries =
    period === "previous"
      ? (daily?.previous ?? null)
      : (daily?.current ?? null);
  const hasDaily =
    dailySeries?.points.some((point) => point.expense > 0) === true;
  const chartWindows = listBridgeCashflowChartWindows(
    trendPoints ?? [],
    hasDaily,
  );
  const chartWindow = resolveBridgeCashflowTrendWindow(
    storedChartWindow,
    chartWindows,
  );
  const showDaily = chartWindow === "month" && dailySeries != null;
  const showMonthly = showTrend && !showDaily;
  const showChart = showDaily || showMonthly;
  const chartWindowLabel = (id: BridgeCashflowTrendWindow) => {
    if (id === "month") return charts.cashflowTrendWindowMonth;
    if (id === "year") {
      const asOfYear = trendPoints?.[trendPoints.length - 1]?.year;
      return asOfYear != null
        ? charts.cashflowTrendWindowYear(asOfYear)
        : charts.cashflowTrendWindow6m;
    }
    return charts.cashflowTrendWindow6m;
  };
  /**
   * Haushalt dashboard (2026-12-21, mockup E): the answer first
   * (Saldo, in and out, the plan), then where the money went (Kategorien)
   * beside „Monat im Blick“, then the Saldo chart beside the goals.
   */
  const cfoGlance = cfoPack
    ? cfoPackGlanceTexts(
        cfoPack,
        {
          runwayUnit: charts.cashflowRunwayUnit,
          spendMultiple: charts.cashflowSpendMultiple,
        },
        formatLocale,
      )
    : null;

  /** Kategorien card: each category of this month against its plan. */
  const categoryPlan = bridgeCategoryWatch(activeSnapshot.categoryPlan ?? []);
  /** Without a plan: where the month's money went. */
  const rawCategorySpend = bridgeCategorySpend(
    activeSnapshot.categoryPlan ?? [],
  );
  // A spending breakdown needs at least 2 distinct categories (or an unassigned
  // bucket) to compare; with a single booking/category, Latest bookings carries it.
  const categorySpend =
    rawCategorySpend &&
    (rawCategorySpend.rows.length + (rawCategorySpend.rest ? 1 : 0) >= 2 ||
      Boolean(rawCategorySpend.unassigned))
      ? rawCategorySpend
      : null;
  /** The contract debited next, as its own line in „Monat im Blick“. */
  const contractNext = contractsCommitted?.next ?? null;

  const actualsDetailHref = (
    flow?: "income" | "expense" | null,
    category?: string | null,
  ) =>
    bridgeHouseholdActualsHref({
      year: activeSnapshot.year,
      month: activeSnapshot.month,
      flow,
      category,
      person,
    });
  /** What has no category yet opens on the list where it gets one. */
  const categoryHref = (category: string | null) =>
    category === BRIDGE_CATEGORY_UNASSIGNED
      ? `${withBudgetSpendView(actualsDetailHref(), "bookings")}#${BUDGET_TRANSACTIONS_INBOX_ID}`
      : actualsDetailHref("expense", category);

  /**
   * „Monat im Blick“: the month's other facts as one list, label over the
   * figure, a quiet line under it. Rows that lead somewhere open it.
   */
  const masked = (text: string, dots?: string) =>
    amountsHidden ? <BridgePrivacyDots text={text} dots={dots} /> : text;
  const glanceFacts: {
    key: string;
    label: string;
    figure: ReactNode;
    /** Longer phrase figures (e.g. spend-multiple) step down a notch to avoid crowding. */
    compactFigure?: boolean;
    /** How the figure is worked out, behind a quiet ⓘ (2026-12-21). */
    help: string;
    sub?: ReactNode;
    href?: string;
  }[] = [];
  if (monthSavingsFigure != null && monthSavingsLabel != null) {
    glanceFacts.push({
      key: "savings",
      label: charts.cashflowSavingsMonth,
      help: charts.glanceSavingsHelp,
      figure: amountsHidden ? (
        <BridgePrivacyDots text={monthSavingsLabel} dots="•••" />
      ) : (
        <RunwayGlance
          figure={monthSavingsFigure}
          unit="%"
          announced={monthSavingsLabel}
        />
      ),
      sub: cfoGlance?.savingsText
        ? masked(`${charts.cashflowSavings} ${cfoGlance.savingsText}`)
        : undefined,
      href: actualsDetailHref(),
    });
  } else if (monthSpendMultiple != null) {
    glanceFacts.push({
      key: "savings",
      label: charts.cashflowSavingsMonth,
      help: charts.glanceSavingsHelp,
      figure: masked(monthSpendMultiple),
      compactFigure: true,
      sub: cfoGlance?.savingsText
        ? masked(`${charts.cashflowSavings} ${cfoGlance.savingsText}`)
        : undefined,
      href: actualsDetailHref(),
    });
  }
  if (cfoGlance?.runwayText) {
    glanceFacts.push({
      key: "runway",
      label: charts.cashflowRunway,
      help: charts.glanceRunwayHelp,
      figure: masked(cfoGlance.runwayText),
    });
  }
  if (contractsCommitted) {
    const text = contractsCommitted.unit
      ? `${contractsCommitted.value} ${contractsCommitted.unit}`
      : contractsCommitted.value;
    glanceFacts.push({
      key: "contracts",
      label: contractsCommitted.label,
      help: charts.glanceContractsHelp,
      figure: amountsHidden ? (
        <BridgePrivacyDots text={text} />
      ) : contractsCommitted.unit ? (
        <RunwayGlance
          figure={contractsCommitted.value}
          unit={contractsCommitted.unit}
          announced={text}
        />
      ) : (
        contractsCommitted.value
      ),
      href: contractsCommitted.href,
    });
  }
  if (contractsCommitted && contractNext) {
    const due = formatDateDayShortMonth(contractNext.dueIso, formatLocale);
    /** Under an amount the date joins the name; without one it is the figure. */
    const dueSub = contractNext.amount != null ? due : null;
    glanceFacts.push({
      key: "next",
      label: charts.monthGlanceNextDebit,
      help: charts.glanceNextHelp,
      figure:
        contractNext.amount != null ? (
          amountsHidden ? (
            <BridgePrivacyDots text={money(contractNext.amount)} />
          ) : (
            <FormattedAmount text={money(contractNext.amount)} />
          )
        ) : (
          due
        ),
      sub: contractNextName ? (
        <BridgeContractNextName name={contractNextName} due={dueSub} />
      ) : (
        (dueSub ?? undefined)
      ),
      href: contractsCommitted.href,
    });
  }
  const glanceCard =
    glanceFacts.length > 0 ? (
      <section
        className="bridge-dashboard-card bridge-hh-glance"
        aria-labelledby="bridge-hh-glance-heading"
        data-bridge-month-glance=""
      >
        <h3 className="bridge-dash-title" id="bridge-hh-glance-heading">
          {charts.monthGlanceTitle}
        </h3>
        <ul className="bridge-hh-glance__list">
          {glanceFacts.map((fact) => (
            // The row opens its page through a stretched link; the ⓘ sits
            // above it, so a button never nests inside the link.
            <li
              key={fact.key}
              data-glance-fact={fact.key}
              data-compact-figure={fact.compactFigure ? "1" : undefined}
              className={cn(
                "bridge-hh-glance__row",
                fact.href && "bridge-hh-glance__row--link",
              )}
            >
              <span className="bridge-hh-glance__label">
                {fact.label}
                <CaptainHelpInfotip
                  ariaLabel={aboutLabel(fact.label)}
                  help={fact.help}
                  side="bottom"
                  align="start"
                  triggerClassName="bridge-hh-help captain-touch"
                  iconClassName="size-3.5"
                  contentClassName="max-w-[17rem]"
                />
              </span>
              {fact.href ? (
                <Link
                  href={fact.href}
                  className="bridge-hh-glance__figure bridge-hh-glance__link captain-focus-ring"
                >
                  <span className="sr-only">{fact.label}: </span>
                  {fact.figure}
                </Link>
              ) : (
                <span className="bridge-hh-glance__figure">{fact.figure}</span>
              )}
              {fact.sub ? (
                <span className="bridge-hh-glance__sub">{fact.sub}</span>
              ) : null}
              {fact.href ? (
                <ChevronRight
                  className="bridge-hh-glance__chevron"
                  aria-hidden
                />
              ) : null}
            </li>
          ))}
        </ul>
      </section>
    ) : null;

  /** The week's hint lines: under the answer, where the month is told. */
  const insightLines = insightSlot ?? (
    <>
      <OverviewInsightLine payload={insights} anchor="cashflow" />
      <OverviewInsightLine payload={insights} anchor="contracts" />
    </>
  );

  /** Saldo chart card: Monat (daily spend) · 6 M · year. */
  const chartCard = showChart ? (
    <div className="bridge-cashflow-spark-cell bridge-dashboard-card">
      <div className="bridge-cashflow-spark-cell__header">
        <h3 className="bridge-dash-title bridge-hh-title-help">
          {showDaily ? charts.cashflowDailyTitle : charts.cashflowTrendTitle}
          {showDaily ? null : (
            <CaptainHelpInfotip
              ariaLabel={aboutLabel(charts.cashflowTrendTitle)}
              help={charts.trendHelp}
              side="bottom"
              align="start"
              triggerClassName="bridge-hh-help captain-touch"
              iconClassName="size-3.5"
              contentClassName="max-w-[17rem]"
            />
          )}
        </h3>
        {chartWindows.length > 1 ? (
          <BridgeCashflowTrendWindows
            points={trendPoints ?? []}
            monthAvailable={hasDaily}
          />
        ) : (
          <p className="captain-type-label text-muted-foreground">
            {chartWindowLabel(chartWindows[0] ?? "6m")}
          </p>
        )}
      </div>
      {showDaily && dailySeries ? (
        <BridgeCashflowDaily
          series={dailySeries}
          monthLabel={activeSnapshot.monthLabel}
        />
      ) : showMonthly && trendPoints ? (
        <BridgeCashflowTrend
          points={trendPoints}
          hideTrailingNet
          hideLabel
          hideWindows
          partialMonth={
            activeSnapshot.monthClosed
              ? null
              : {
                  year: activeSnapshot.year,
                  month: activeSnapshot.month,
                }
          }
          className="bridge-cashflow-trend--tile"
          summary
        />
      ) : null}
    </div>
  ) : null;

  const headingMonth = new Date(
    activeSnapshot.year,
    activeSnapshot.month - 1,
    1,
  ).toLocaleString(formatLocale, { month: "long" });
  const emptyCopy =
    period === "previous"
      ? charts.cashflowEmptyLast
      : hasPrevious
        ? charts.cashflowEmptyWithLast
        : charts.cashflowEmpty;

  return (
    <section
      className={cn(
        "bridge-panel bridge-cashflow-section",
        !isEmpty && "bridge-cashflow-section--with-kpis",
        compactEmpty && "bridge-cashflow-section--compact-empty",
        className,
      )}
      aria-labelledby="bridge-cashflow-heading"
      data-bridge-cashflow={activeSnapshot.status}
      data-bridge-cashflow-period={period}
      data-bridge-cashflow-kpis={isEmpty ? "0" : "1"}
    >
      {/* Copy stack (title + subtitle) | toggle — toggle must not stretch the title row. */}
      <div className="bridge-instrument-header w-full">
        <div className="bridge-instrument-header__copy">
          <p
            className="bridge-section-label bridge-instrument-header__title"
            id="bridge-cashflow-heading"
          >
            {/* The Haushalt page title names the book; this row names the month. */}
            <span className="bridge-cashflow-dashboard-month">
              {headingMonth} {activeSnapshot.year}
            </span>
          </p>
          <p className="sr-only">
            {charts.cashflowSrOnly(activeSnapshot.monthLabel)}
          </p>
        </div>
        <div className="bridge-instrument-header__mode flex items-center gap-2 max-md:flex-col">
          {hasPrevious ? (
            <BridgeInstrumentModeToggle
              ariaLabel={charts.cashflowPeriodAria}
              value={period}
              onChange={onPeriodChange}
              /* Timeline: Last (left) · This (right). */
              options={[
                {
                  id: "previous" as const,
                  label: charts.cashflowPeriodLast,
                },
                {
                  id: "current" as const,
                  label: charts.cashflowPeriodThis,
                },
              ]}
            />
          ) : null}
        </div>
      </div>

      {isEmpty ? (
        <div
          className={cn(
            "bridge-cashflow-empty bridge-hh",
            compactEmpty && "bridge-cashflow-empty--compact",
          )}
        >
          {compactEmpty ? (
            <>
              <p className="bridge-cashflow-empty__copy">{emptyCopy}</p>
              <div className="bridge-cashflow-actions">
                <Link
                  href={actualsDetailHref()}
                  className="bridge-cashflow-cta captain-focus-ring"
                >
                  {charts.cashflowActualsCta}
                </Link>
              </div>
            </>
          ) : (
            <BridgeEmptyMonth
              title={emptyCopy}
              addHref={
                period === "previous"
                  ? null
                  : withHouseholdPersonQuery(ACTIVATION_FETCH_HAND_HREF, person)
              }
              bookingsHref={actualsDetailHref()}
              /* A plan but no spending yet: the whole plan is still free. */
              plan={
                planGauge && planFigure != null ? (
                  <div className="bridge-cashflow-empty__plan">
                    <p className="captain-type-label text-muted-foreground">
                      {charts.cashflowPlanUsed}
                    </p>
                    <BridgePlanGauge
                      gauge={planGauge}
                      masked={amountsHidden}
                      pace={planPace}
                      roomLabel={planRoomLabel}
                      figure={planFigure}
                    />
                  </div>
                ) : null
              }
              glance={glanceCard}
              chart={showMonthly ? chartCard : null}
              goals={sideSlot}
            />
          )}
          {insightSlot ?? (
            <>
              <OverviewInsightLine payload={insights} anchor="cashflow" />
              <OverviewInsightLine payload={insights} anchor="contracts" />
            </>
          )}
          {aside ? <div className="bridge-household-lower">{aside}</div> : null}
        </div>
      ) : (
        <div className="bridge-cashflow-body bridge-hh">
          <BridgeOverviewPulse className="bridge-cashflow-kpi-pulse">
            <BridgeHouseholdHero
              monthName={headingMonth}
              asOfLabel={mtdAsOfLabel}
              net={activeSnapshot.netActual}
              income={activeSnapshot.incomeActual}
              spend={activeSnapshot.expenseActual}
              planned={planGauge ? activeSnapshot.expensePlanned : null}
              monthClosed={activeSnapshot.monthClosed}
              gauge={planGauge}
              partLabel={(key) =>
                key === "__rest"
                  ? charts.cashflowTopSpendRest
                  : categoryLabel(key)
              }
              netHref={actualsDetailHref()}
              planHref={
                hasBudgetPlan
                  ? null
                  : withHouseholdPersonQuery(activeSnapshot.planHref, person)
              }
              incomeHref={actualsDetailHref("income")}
              spendHref={actualsDetailHref("expense")}
              amountsHidden={amountsHidden}
              onAmountsHiddenChange={setAmountsHidden}
              explain={
                <ExplainNumberLink
                  showIcon
                  className="bridge-hh-help__explain"
                  context={{
                    topic: "household-kpi",
                    highlightId: "household-net",
                    label: charts.cashflowNet,
                    value: netLabel,
                    periodLabel: activeSnapshot.monthLabel,
                  }}
                />
              }
              footer={insightLines}
            />
          </BridgeOverviewPulse>
          {categoryPlan || categorySpend || glanceCard ? (
            <div
              className="bridge-hh-row"
              data-row="where"
              data-split={
                (categoryPlan || categorySpend) && glanceCard ? "1" : "0"
              }
            >
              {categoryPlan ? (
                <BridgeCategoryPlanCard
                  watch={categoryPlan}
                  categoryLabel={categoryLabel}
                  rowHref={categoryHref}
                  planHref={withHouseholdPersonQuery(
                    activeSnapshot.planHref,
                    person,
                  )}
                  amountsHidden={amountsHidden}
                />
              ) : categorySpend ? (
                <BridgeCategorySpendCard
                  spend={categorySpend}
                  categoryLabel={categoryLabel}
                  rowHref={categoryHref}
                  amountsHidden={amountsHidden}
                />
              ) : null}
              {glanceCard}
            </div>
          ) : null}
          {chartCard || sideSlot ? (
            <div
              className="bridge-hh-row"
              data-row="trend"
              data-split={chartCard && sideSlot ? "1" : "0"}
            >
              {chartCard}
              {sideSlot ? (
                <div className="bridge-hh-row__side">{sideSlot}</div>
              ) : null}
            </div>
          ) : null}
          {aside ? (
            <div className="bridge-household-lower">
              <div className="bridge-household-lower__bookings">{aside}</div>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
