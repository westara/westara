/** Client-safe household snapshot PDF — pure helpers (no jsPDF). */

import { BRIDGE_DAY_DRIVERS_LIMIT } from "@/lib/captain/bridge/bridge-shared";
import type { FamilyWealthTrendDirection } from "@/lib/captain/bridge/family-wealth-shared";
import { formatCashOnHandLabel } from "@/lib/captain/bridge/treasury-shared";
import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import { foldEuropeanLetters } from "@/lib/captain/core/european-letters-shared";
import type { FamilyWealthCopy } from "@/lib/captain/core/family-wealth-copy-keys";
import { formatFamilyWealthMessage } from "@/lib/captain/core/family-wealth-copy-loader";
import { formatMoney, formatSignedPct } from "@/lib/captain/core/formatters";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";
import { reportPdfSafeText } from "@/lib/captain/reports/pdf/report-pdf-shared";
import type { CaptainLocale } from "@/lib/i18n/config";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";

export type HouseholdSnapshotHighlight = {
  /** Recap driver id when known — de-dupe by key, not translated label. */
  id?: string;
  label: string;
  value: string;
};

export type HouseholdSnapshotHolding = {
  symbol: string;
  name: string | null;
  value: number;
  pct: number;
  kind: "holding" | "cash" | "btc" | "xbt" | "other";
};

export type HouseholdSnapshotSpendCategory = {
  category: string;
  actual: number;
};

export type HouseholdSnapshotCashflowYtd = {
  incomeActual: number;
  expenseActual: number;
  netActual: number;
  expensePlanned: number;
  expenseSpentPct: number | null;
};

export type HouseholdSnapshotActivityRow = {
  title: string;
  date: string;
  amount: number;
  kind: "actuals" | "logbook";
};

export type HouseholdSnapshotTreasury = {
  cashValue: number;
  btcValue: number;
  equitiesValue: number;
  cashPct: number;
  btcPct: number;
  equitiesPct: number;
  /** BLAKE2b XBT. Omitted when the book has none. */
  xbtValue?: number;
  xbtPct?: number;
};

export type HouseholdSnapshotTrend = {
  values: number[];
  trendPct: number | null;
  trendDirection: FamilyWealthTrendDirection;
};

export type HouseholdSnapshotExportInput = {
  householdName?: string | null;
  generatedAt?: Date;
  locale: CaptainLocale;
  /** Portfolio reporting currency for PDF money. */
  baseCurrency?: string;
  focus: CaptainFocus;
  hasPortfolio: boolean;
  hasHousehold: boolean;
  year: number;
  month: number;
  monthLabel: string;
  totalAum: number | null;
  dayChange: number | null;
  dayChangePct: number | null;
  cashOnHand: number | null;
  cashCurrencies: string[];
  cashAsOfDate: string | null;
  envelopeAvailable: number | null;
  incomeActual: number | null;
  incomePlanned: number | null;
  expenseActual: number | null;
  expensePlanned: number | null;
  netActual: number | null;
  topExpenseCategory: string | null;
  topExpenseActual: number | null;
  monthOverMonthChip: string | null;
  /** EUR savings vs last month when the chip is amount-backed. */
  monthOverMonthAmount?: number | null;
  highlights: HouseholdSnapshotHighlight[];
  encouragementLine: string | null;
  treasury: HouseholdSnapshotTreasury | null;
  trend: HouseholdSnapshotTrend | null;
  /** `{type} · name · as of {date}` lines; total already includes nets. */
  illiquidFootnotes?: string[];
  /** Pre-localized Me / person label; omit All (default). */
  personScopeLabel?: string | null;
  positionCount?: number | null;
  openPnl?: number | null;
  openPnlPct?: number | null;
  realizedYtdPnl?: number | null;
  realizedYtdPct?: number | null;
  allocationHoldings?: HouseholdSnapshotHolding[];
  topSpendCategories?: HouseholdSnapshotSpendCategory[];
  cashflowYtd?: HouseholdSnapshotCashflowYtd | null;
  contractsCommittedMonthly?: number | null;
  recentActivity?: HouseholdSnapshotActivityRow[];
  /** 1–3 symbols that drove today's move. */
  dayDriverSymbols?: string[] | null;
  /** Market / FX as-of day for the subtitle. */
  marketAsOf?: string | null;
  cashflowTrend?: Array<{ label: string; netActual: number }>;
};

/** Localized strings for the PDF renderer (from familyWealth copy). */
export type HouseholdSnapshotPdfLabels = {
  documentTitle: string;
  brandSubtitle: string;
  generatedTemplate: string;
  familyWealth: string;
  cashOnHand: string;
  readyToAssign: string;
  today: string;
  dayChange: string;
  income: string;
  spent: string;
  net: string;
  planned: string;
  actual: string;
  sectionWealth: string;
  sectionMonth: string;
  sectionHighlights: string;
  cash: string;
  bitcoin: string;
  equities: string;
  topCategory: string;
  footer: string;
  footerSecondary: string;
  confidential: string;
  personalData: string;
  refTemplate: string;
  trendGrowing: string;
  trendDown: string;
  trendSteady: string;
  trendBuilding: string;
  asOfTemplate: string;
  filenameSlug: string;
  planHintTemplate: string;
  allocation: string;
  netWorthTrend: string;
  pageFooter: string;
  sectionHoldings: string;
  sectionActivity: string;
  colHolding: string;
  colValue: string;
  colWeight: string;
  colCategory: string;
  colOfPlan: string;
  colDate: string;
  colAmount: string;
  colActivity: string;
  ytd: string;
  unrealized: string;
  realizedYtd: string;
  positions: string;
  committed: string;
  momBetterTemplate: string;
  holdingsOther: string;
  ofPlanTemplate: string;
  cashflowTrend: string;
};

export type SnapshotLayoutMode = "full" | "household" | "portfolio";

export type SnapshotLayout = {
  mode: SnapshotLayoutMode;
  showWealth: boolean;
  showHouseholdMonth: boolean;
  showTreasury: boolean;
  showTrend: boolean;
  heroKind: "family_wealth" | "ready_to_assign" | "cash_on_hand";
};

/** Helvetica-safe text: strip NBSP / word-joiners / unicode minus from formatters. */
export function pdfSafeText(value: string): string {
  return reportPdfSafeText(value);
}

export function hasHouseholdSnapshotSignal(
  snapshot: Pick<
    HouseholdSnapshotExportInput,
    | "totalAum"
    | "cashOnHand"
    | "incomeActual"
    | "expenseActual"
    | "netActual"
    | "envelopeAvailable"
  >,
): boolean {
  return (
    snapshot.totalAum != null ||
    snapshot.cashOnHand != null ||
    snapshot.incomeActual != null ||
    snapshot.expenseActual != null ||
    snapshot.netActual != null ||
    snapshot.envelopeAvailable != null
  );
}

/** Normalize labels for highlight de-dupe (EN/DE, case, spacing). */
export function normalizeSnapshotLabel(label: string): string {
  return foldEuropeanLetters(label.trim())
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function resolveSnapshotLayout(
  input: Pick<
    HouseholdSnapshotExportInput,
    | "focus"
    | "hasPortfolio"
    | "hasHousehold"
    | "totalAum"
    | "treasury"
    | "trend"
    | "incomeActual"
    | "expenseActual"
    | "netActual"
    | "envelopeAvailable"
    | "cashOnHand"
  >,
): SnapshotLayout {
  const wealthAllowed = input.focus !== "household";
  const householdAllowed = input.focus !== "portfolio";

  const hasWealthSignal =
    wealthAllowed &&
    (input.hasPortfolio ||
      (input.totalAum != null && Number.isFinite(input.totalAum)));
  const hasMonthSignal =
    householdAllowed &&
    (input.hasHousehold ||
      input.incomeActual != null ||
      input.expenseActual != null ||
      input.netActual != null ||
      input.envelopeAvailable != null);

  const showWealth = hasWealthSignal;
  const showHouseholdMonth = hasMonthSignal;
  const showTreasury =
    showWealth &&
    input.treasury != null &&
    (input.treasury.cashValue > 0 ||
      input.treasury.btcValue > 0 ||
      input.treasury.equitiesValue > 0);
  const showTrend =
    showWealth &&
    input.trend != null &&
    input.trend.values.filter((v) => Number.isFinite(v) && v > 0).length >= 2;

  let mode: SnapshotLayoutMode = "full";
  if (showWealth && showHouseholdMonth) mode = "full";
  else if (showHouseholdMonth) mode = "household";
  else mode = "portfolio";

  let heroKind: SnapshotLayout["heroKind"] = "family_wealth";
  if (!showWealth) {
    if (input.envelopeAvailable != null) heroKind = "ready_to_assign";
    else heroKind = "cash_on_hand";
  }

  return {
    mode,
    showWealth,
    showHouseholdMonth,
    showTreasury,
    showTrend,
    heroKind,
  };
}

export function householdSnapshotPdfLabelsFromCopy(
  copy: FamilyWealthCopy,
): HouseholdSnapshotPdfLabels {
  return {
    documentTitle: copy.snapshotPdfTitle,
    brandSubtitle: copy.snapshotPdfBrand,
    generatedTemplate: copy.snapshotPdfGenerated,
    familyWealth: copy.snapshotPdfFamilyWealth,
    cashOnHand: copy.snapshotPdfCashOnHand,
    readyToAssign: copy.snapshotPdfReadyToAssign,
    today: copy.snapshotPdfToday,
    dayChange: copy.snapshotPdfDayChange,
    income: copy.snapshotPdfIncome,
    spent: copy.snapshotPdfSpent,
    net: copy.snapshotPdfNet,
    planned: copy.snapshotPdfPlanned,
    actual: copy.snapshotPdfActual,
    sectionWealth: copy.snapshotPdfSectionWealth,
    sectionMonth: copy.snapshotPdfSectionMonth,
    sectionHighlights: copy.snapshotPdfSectionHighlights,
    cash: copy.snapshotPdfCash,
    bitcoin: copy.snapshotPdfBitcoin,
    equities: copy.snapshotPdfEquities,
    topCategory: copy.snapshotPdfTopCategory,
    footer: copy.snapshotPdfFooter,
    footerSecondary: copy.snapshotPdfFooterSecondary,
    confidential: copy.snapshotPdfConfidential,
    personalData: copy.snapshotPdfPersonalData,
    refTemplate: copy.snapshotPdfRef,
    trendGrowing: copy.snapshotPdfTrendGrowing,
    trendDown: copy.snapshotPdfTrendDown,
    trendSteady: copy.snapshotPdfTrendSteady,
    trendBuilding: copy.snapshotPdfTrendBuilding,
    asOfTemplate: copy.snapshotPdfAsOf,
    filenameSlug: copy.snapshotPdfFilenameSlug,
    planHintTemplate: copy.snapshotPdfPlanHint,
    allocation: copy.snapshotPdfAllocation,
    netWorthTrend: copy.snapshotPdfNetWorthTrend,
    pageFooter: copy.snapshotPdfPageFooter,
    sectionHoldings: copy.snapshotPdfSectionHoldings,
    sectionActivity: copy.snapshotPdfSectionActivity,
    colHolding: copy.snapshotPdfColHolding,
    colValue: copy.snapshotPdfColValue,
    colWeight: copy.snapshotPdfColWeight,
    colCategory: copy.snapshotPdfColCategory,
    colOfPlan: copy.snapshotPdfColOfPlan,
    colDate: copy.snapshotPdfColDate,
    colAmount: copy.snapshotPdfColAmount,
    colActivity: copy.snapshotPdfColActivity,
    ytd: copy.snapshotPdfYtd,
    unrealized: copy.snapshotPdfUnrealized,
    realizedYtd: copy.snapshotPdfRealizedYtd,
    positions: copy.snapshotPdfPositions,
    committed: copy.snapshotPdfCommitted,
    momBetterTemplate: copy.snapshotPdfMomBetterTemplate,
    holdingsOther: copy.snapshotPdfHoldingsOther,
    ofPlanTemplate: copy.snapshotPdfOfPlan,
    cashflowTrend: copy.snapshotPdfCashflowTrend,
  };
}

export function formatSnapshotEur(
  value: number | null | undefined,
  locale: CaptainLocale,
  precise = false,
  currency: string = DEFAULT_PORTFOLIO_BASE,
): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return pdfSafeText(
    formatMoney(value, currency, precise, formatLocaleForUiLocale(locale)),
  );
}

export function formatSnapshotPct(
  value: number | null | undefined,
  locale: CaptainLocale,
): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return pdfSafeText(formatSignedPct(value, formatLocaleForUiLocale(locale)));
}

/** Allocation weights — no leading + (7.2% not +7.20%). */
export function formatSnapshotPctUnsigned(
  value: number | null | undefined,
  locale: CaptainLocale,
): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return formatSnapshotPct(value, locale).replace(/^[+＋]/, "");
}

export function formatSnapshotGeneratedAt(
  date: Date,
  locale: CaptainLocale,
  labels: Pick<HouseholdSnapshotPdfLabels, "generatedTemplate">,
): string {
  const dateLabel = date.toLocaleString(locale === "de" ? "de-DE" : "en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  return formatFamilyWealthMessage(labels.generatedTemplate, {
    date: dateLabel,
  });
}

export function formatSnapshotTrendLabel(
  trendPct: number | null,
  direction: FamilyWealthTrendDirection,
  locale: CaptainLocale,
  labels: Pick<
    HouseholdSnapshotPdfLabels,
    "trendGrowing" | "trendDown" | "trendSteady" | "trendBuilding"
  >,
): string {
  if (trendPct == null) return labels.trendBuilding;
  const pct = formatSnapshotPct(trendPct, locale);
  if (direction === "up") {
    return formatFamilyWealthMessage(labels.trendGrowing, { pct });
  }
  if (direction === "down") {
    return formatFamilyWealthMessage(labels.trendDown, { pct });
  }
  return formatFamilyWealthMessage(labels.trendSteady, { pct });
}

export function formatSnapshotCashOnHandLabel(
  currencies: string[],
  labels: Pick<HouseholdSnapshotPdfLabels, "cashOnHand">,
): string {
  return formatCashOnHandLabel(currencies, labels.cashOnHand);
}

export function formatSnapshotDate(
  isoDate: string | null | undefined,
  locale: CaptainLocale,
): string | null {
  if (!isoDate?.trim()) return null;
  const raw = isoDate.trim();
  const day = raw.slice(0, 10);
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(day)
    ? new Date(`${day}T12:00:00`)
    : new Date(raw);
  if (!Number.isFinite(parsed.getTime())) return pdfSafeText(raw);
  return parsed.toLocaleDateString(formatLocaleForUiLocale(locale), {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatSnapshotAsOf(
  isoDate: string | null | undefined,
  locale: CaptainLocale,
  labels: Pick<HouseholdSnapshotPdfLabels, "asOfTemplate">,
): string | null {
  const dateLabel = formatSnapshotDate(isoDate, locale);
  if (!dateLabel) return null;
  return formatFamilyWealthMessage(labels.asOfTemplate, { date: dateLabel });
}

export function formatPlanHint(
  planned: number | null | undefined,
  locale: CaptainLocale,
  labels: Pick<HouseholdSnapshotPdfLabels, "planHintTemplate">,
  currency: string = DEFAULT_PORTFOLIO_BASE,
): string | null {
  if (planned == null || !Number.isFinite(planned) || planned <= 0) {
    return null;
  }
  return formatFamilyWealthMessage(labels.planHintTemplate, {
    amount: formatSnapshotEur(planned, locale, false, currency),
  });
}

export function hasNonZeroMoney(
  value: number | null | undefined,
): value is number {
  return value != null && Number.isFinite(value) && value !== 0;
}

export function hasPositiveMoney(
  value: number | null | undefined,
): value is number {
  return value != null && Number.isFinite(value) && value > 0;
}

export function householdSnapshotFilename(
  input: Pick<HouseholdSnapshotExportInput, "year" | "month" | "generatedAt">,
  labels: Pick<HouseholdSnapshotPdfLabels, "filenameSlug">,
): string {
  const y = input.year;
  const m = String(input.month).padStart(2, "0");
  if (Number.isFinite(y) && Number.isFinite(input.month) && input.month >= 1) {
    return `${labels.filenameSlug}-${y}-${m}.pdf`;
  }
  const slug = (input.generatedAt ?? new Date()).toISOString().slice(0, 10);
  return `${labels.filenameSlug}-${slug}.pdf`;
}

export type AllocationBarSlice = {
  key: "cash" | "btc" | "equities" | "xbt";
  label: string;
  value: number;
  pct: number;
  /** RGB 0–255 */
  color: [number, number, number];
};

const ALLOCATION_COLORS: Record<
  AllocationBarSlice["key"],
  [number, number, number]
> = {
  cash: [100, 116, 139],
  /** Bitcoin orange #F7931A — match CAPTAIN_BTC_ORANGE_RGB */
  btc: [247, 147, 26],
  equities: [59, 115, 183],
  /** Navy #3d4f86. Apart from Bitcoin orange. */
  xbt: [61, 79, 134],
};

export function buildAllocationBarSlices(
  treasury: HouseholdSnapshotTreasury,
  labels: Pick<HouseholdSnapshotPdfLabels, "cash" | "bitcoin" | "equities">,
): AllocationBarSlice[] {
  const candidates: Array<Omit<AllocationBarSlice, "color">> = [
    {
      key: "cash",
      label: labels.cash,
      value: treasury.cashValue,
      pct: treasury.cashPct,
    },
    {
      key: "btc",
      label: labels.bitcoin,
      value: treasury.btcValue,
      pct: treasury.btcPct,
    },
    {
      key: "equities",
      label: labels.equities,
      value: treasury.equitiesValue,
      pct: treasury.equitiesPct,
    },
  ];
  const xbtValue = treasury.xbtValue ?? 0;
  const xbtPct = treasury.xbtPct ?? 0;
  if (xbtValue > 0 || xbtPct > 0) {
    candidates.push({
      key: "xbt",
      label: "Bitcoin XBT",
      value: xbtValue,
      pct: xbtPct,
    });
  }
  return candidates
    .filter((slice) => slice.value > 0 || slice.pct > 0)
    .map((slice) => ({
      ...slice,
      color: ALLOCATION_COLORS[slice.key],
    }));
}

/** Normalized 0–1 sparkline points for jsPDF line drawing. */
export function sparklineNormalizedPoints(
  values: number[],
): Array<{ x: number; y: number }> {
  const valid = values.filter((v) => Number.isFinite(v) && v > 0);
  if (valid.length < 2) return [];
  const min = Math.min(...valid);
  const max = Math.max(...valid);
  const range = max - min || 1;
  return valid.map((value, index) => ({
    x: index / (valid.length - 1),
    y: 1 - (value - min) / range,
  }));
}

/** Recap ids that already have a structured PDF section. */
export const SNAPSHOT_STRUCTURED_HIGHLIGHT_IDS = new Set([
  "household-spend",
  "household-income",
  "household-net",
  "portfolio-aum",
  "portfolio-day",
  "portfolio-trend",
]);

/**
 * Cap highlights and drop rows whose labels already appear elsewhere
 * on the page (income / net / family wealth, etc.).
 */
export function filterSnapshotHighlights(
  highlights: HouseholdSnapshotHighlight[],
  options?: {
    max?: number;
    /** Labels already shown as hero / KPI / column metrics. */
    excludeLabels?: string[];
    /** Recap ids already owned by structured sections. */
    excludeIds?: Iterable<string>;
  },
): HouseholdSnapshotHighlight[] {
  const max = options?.max ?? 3;
  const excluded = new Set(
    (options?.excludeLabels ?? []).map(normalizeSnapshotLabel).filter(Boolean),
  );
  const excludedIds = new Set(
    options?.excludeIds ?? SNAPSHOT_STRUCTURED_HIGHLIGHT_IDS,
  );
  return highlights
    .filter((h) => h.label.trim() && h.value.trim())
    .filter((h) => !h.id || !excludedIds.has(h.id))
    .filter((h) => !excluded.has(normalizeSnapshotLabel(h.label)))
    .slice(0, max);
}

/** Labels used by structured PDF sections — used to de-dupe highlights. */
export function snapshotStructuredLabels(
  labels: HouseholdSnapshotPdfLabels,
  input: Pick<
    HouseholdSnapshotExportInput,
    "cashCurrencies" | "topExpenseCategory"
  >,
): string[] {
  const cashLabel = formatSnapshotCashOnHandLabel(input.cashCurrencies, labels);
  const out = [
    labels.familyWealth,
    labels.cashOnHand,
    cashLabel,
    labels.readyToAssign,
    labels.today,
    labels.dayChange,
    labels.income,
    labels.spent,
    labels.net,
    labels.topCategory,
    labels.allocation,
    labels.netWorthTrend,
  ];
  if (input.topExpenseCategory?.trim()) {
    out.push(input.topExpenseCategory.trim());
  }
  return out;
}

export function resolveHeroMetric(
  input: HouseholdSnapshotExportInput,
  layout: SnapshotLayout,
  labels: HouseholdSnapshotPdfLabels,
): { label: string; value: string; hint: string | null } {
  const locale = input.locale;
  if (layout.heroKind === "family_wealth") {
    const hasDayMove =
      hasNonZeroMoney(input.dayChange) || hasNonZeroMoney(input.dayChangePct);
    const dayPct =
      hasDayMove && input.dayChangePct != null
        ? formatSnapshotPct(input.dayChangePct, locale)
        : null;
    const dayEur =
      hasDayMove && input.dayChange != null
        ? formatSnapshotEur(input.dayChange, locale, false, input.baseCurrency)
        : null;
    let hint: string | null = null;
    if (dayPct && dayEur && dayPct !== "—") {
      hint = `${labels.today} ${dayPct} · ${dayEur}`;
    } else if (dayPct && dayPct !== "—") {
      hint = `${labels.today} ${dayPct}`;
    }
    const drivers = (input.dayDriverSymbols ?? [])
      .map((symbol) => symbol.trim())
      .filter(Boolean)
      .slice(0, BRIDGE_DAY_DRIVERS_LIMIT);
    if (drivers.length > 0) {
      const line = drivers.join(" · ");
      hint = hint ? `${hint} · ${line}` : line;
    }
    return {
      label: labels.familyWealth,
      value: formatSnapshotEur(
        input.totalAum,
        locale,
        false,
        input.baseCurrency,
      ),
      hint,
    };
  }
  if (layout.heroKind === "ready_to_assign") {
    return {
      label: labels.readyToAssign,
      value: formatSnapshotEur(
        input.envelopeAvailable,
        locale,
        false,
        input.baseCurrency,
      ),
      hint:
        input.cashOnHand != null
          ? `${formatSnapshotCashOnHandLabel(input.cashCurrencies, labels)} ${formatSnapshotEur(input.cashOnHand, locale, false, input.baseCurrency)}`
          : null,
    };
  }
  return {
    label: formatSnapshotCashOnHandLabel(input.cashCurrencies, labels),
    value: formatSnapshotEur(
      input.cashOnHand,
      locale,
      false,
      input.baseCurrency,
    ),
    hint:
      input.envelopeAvailable != null
        ? `${labels.readyToAssign} ${formatSnapshotEur(input.envelopeAvailable, locale, false, input.baseCurrency)}`
        : null,
  };
}

export type SnapshotKpiStripItem = {
  label: string;
  value: string;
  hint: string | null;
};

export type SnapshotKpiStripOptions = {
  /**
   * When both wealth + month columns render, skip the strip entirely —
   * columns own the detail; the strip would only repeat them.
   */
  dualColumns: boolean;
  max?: number;
};

/**
 * Compact KPI strip under the hero — only when a single body column
 * would leave the page thin. Dual-column layouts skip the strip.
 * Never repeats the hero primary metric.
 */
export function buildSnapshotKpiStrip(
  input: HouseholdSnapshotExportInput,
  layout: SnapshotLayout,
  labels: HouseholdSnapshotPdfLabels,
  options: SnapshotKpiStripOptions,
): SnapshotKpiStripItem[] {
  if (options.dualColumns) return [];

  const max = options.max ?? 3;
  const locale = input.locale;
  const items: SnapshotKpiStripItem[] = [];

  const push = (
    label: string,
    value: number | null | undefined,
    hint?: string | null,
    allowNegative = false,
  ) => {
    if (allowNegative ? !hasNonZeroMoney(value) : !hasPositiveMoney(value)) {
      return;
    }
    if (items.length >= max) return;
    items.push({
      label,
      value: formatSnapshotEur(value, locale, false, input.baseCurrency),
      hint: hint?.trim() ? hint : null,
    });
  };

  // Portfolio-only: liquidity + day move under wealth hero.
  if (layout.showWealth && !layout.showHouseholdMonth) {
    if (layout.heroKind !== "cash_on_hand") {
      push(
        formatSnapshotCashOnHandLabel(input.cashCurrencies, labels),
        input.cashOnHand,
        formatSnapshotAsOf(input.cashAsOfDate, locale, labels),
      );
    }
    if (layout.heroKind !== "ready_to_assign") {
      push(labels.readyToAssign, input.envelopeAvailable, null, true);
    }
    // Day change only if not already the hero hint (wealth hero shows today %).
    if (layout.heroKind !== "family_wealth" && input.dayChange != null) {
      push(
        labels.dayChange,
        input.dayChange,
        input.dayChangePct != null
          ? formatSnapshotPct(input.dayChangePct, locale)
          : null,
      );
    }
    return items.slice(0, max);
  }

  // Household-only: secondary cash/month pulse under ready-to-assign/cash hero.
  // Month column owns income/spent/net — strip only adds cash when hero is envelope.
  if (layout.showHouseholdMonth && !layout.showWealth) {
    if (layout.heroKind === "ready_to_assign" && input.cashOnHand != null) {
      push(
        formatSnapshotCashOnHandLabel(input.cashCurrencies, labels),
        input.cashOnHand,
        formatSnapshotAsOf(input.cashAsOfDate, locale, labels),
      );
    }
    if (layout.heroKind === "cash_on_hand" && input.envelopeAvailable != null) {
      push(labels.readyToAssign, input.envelopeAvailable, null);
    }
    // If month signal is thin, surface net as a single secondary KPI.
    if (
      items.length === 0 &&
      input.netActual != null &&
      layout.heroKind !== "family_wealth"
    ) {
      push(labels.net, input.netActual, null);
    }
    return items.slice(0, max);
  }

  return items.slice(0, max);
}

/** Whether wealth + month body columns will both render (drives strip/columns). */
export function resolveSnapshotBodyColumns(
  input: HouseholdSnapshotExportInput,
  layout: SnapshotLayout,
): { showWealthCol: boolean; showMonthCol: boolean; dualColumns: boolean } {
  const hasWealthBody =
    (layout.showTreasury && input.treasury != null) ||
    (layout.showWealth && hasPositiveMoney(input.cashOnHand)) ||
    (layout.showWealth && hasNonZeroMoney(input.envelopeAvailable));
  const showWealthCol = layout.showWealth && hasWealthBody;
  const showMonthCol = layout.showHouseholdMonth;
  return {
    showWealthCol,
    showMonthCol,
    dualColumns: showWealthCol && showMonthCol,
  };
}

/** True when the browser can share a PDF file via the Web Share API. */
export function canSharePdfFile(file: File): boolean {
  if (typeof navigator === "undefined") return false;
  const nav = navigator as Navigator & {
    canShare?: (data?: ShareData) => boolean;
    share?: (data?: ShareData) => Promise<void>;
  };
  if (typeof nav.share !== "function") return false;
  if (typeof nav.canShare !== "function") return true;
  try {
    return nav.canShare({ files: [file] });
  } catch {
    return false;
  }
}

export function downloadBlobFile(blob: Blob, filename: string): void {
  if (typeof document === "undefined") return;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Revoke after the browser has a chance to start the download.
  window.setTimeout(() => URL.revokeObjectURL(url), 2_000);
}
