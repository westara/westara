/** Client-safe household snapshot PDF — pure helpers (no jsPDF). */

import type { FamilyWealthTrendDirection } from "@/lib/captain/bridge/family-wealth-shared";
import { formatCashOnHandLabel } from "@/lib/captain/bridge/treasury-shared";
import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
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

/** One-line text for the PDF and its share text. */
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
