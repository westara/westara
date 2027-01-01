import { DEFAULT_CAPTAIN_TIMEZONE } from "@/lib/captain/profile/timezone-shared";
import {
  DEFAULT_CAPTAIN_LOCALE,
  formatLocaleForUiLocale,
  numberFormatLocale,
  numericDateFormatLocale,
  usesEuropeanDateOrder,
} from "@/lib/i18n/config";

/** Fallback when callers omit formatLocale — matches default UI locale. */
export const DEFAULT_FORMAT_LOCALE = formatLocaleForUiLocale(
  DEFAULT_CAPTAIN_LOCALE,
);

/**
 * Keep money / qty / date tokens on one line:
 * spaces → NBSP, leading ASCII "-" → minus, word-joiner after +/− so signs
 * never wrap away from the digits.
 */
export function protectNumericDisplay(value: string): string {
  if (!value || value === "—") return value;
  return (
    value
      .replace(/[\u0020\u00A0\u202F\u2009\u2007]/g, "\u00A0")
      .replace(/^-/, "\u2212")
      // A second pass must not stack joiners. Two of them detach "+" from the
      // digits, so a signed % stays a literal plus instead of the dreieck.
      .replace(/([+\u2212])(?!\u2060)/g, "$1\u2060")
  );
}

const moneyFormatters = new Map<string, Intl.NumberFormat>();
const moneyPreciseFormatters = new Map<string, Intl.NumberFormat>();
const btcFormatters = new Map<string, Intl.NumberFormat>();
const pctFormatters = new Map<string, Intl.NumberFormat>();
const qtyFormatters = new Map<string, Intl.NumberFormat>();
const qtyWholeFormatters = new Map<string, Intl.NumberFormat>();
const dateFormatters = new Map<string, Intl.DateTimeFormat>();
const dateMediumFormatters = new Map<string, Intl.DateTimeFormat>();
const dateDayShortMonthFormatters = new Map<string, Intl.DateTimeFormat>();
const dateTimeFormatters = new Map<string, Intl.DateTimeFormat>();
const monthShortFormatters = new Map<string, Intl.DateTimeFormat>();
const monthLongFormatters = new Map<string, Intl.DateTimeFormat>();
const monthYearFormatters = new Map<string, Intl.DateTimeFormat>();

/** 3-letter English shorts — Node ICU 78 `en-GB`/`en-DE` emit “Sept”; Chromium emits “Sep”. */
const ENGLISH_SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const ENGLISH_SEPT_RE = /^sept\.?$/i;

/** Full English names — fallback when `Intl` rejects the locale. */
const ENGLISH_LONG_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

function moneyFormatter(
  currency: string,
  precise: boolean,
  formatLocale: string,
) {
  const code = currency.trim().toUpperCase() || "EUR";
  const resolved = numberFormatLocale(formatLocale);
  const cacheKey = `${resolved}:${code}:${precise ? "precise" : "compact"}`;
  const cache = precise ? moneyPreciseFormatters : moneyFormatters;
  let fmt = cache.get(cacheKey);
  if (!fmt) {
    fmt = new Intl.NumberFormat(resolved, {
      style: "currency",
      currency: code,
      ...(precise
        ? { minimumFractionDigits: 2, maximumFractionDigits: 2 }
        : { maximumFractionDigits: 0 }),
    });
    cache.set(cacheKey, fmt);
  }
  return fmt;
}

function btcFormatter(precise: boolean, formatLocale: string) {
  const resolved = numberFormatLocale(formatLocale);
  const cacheKey = `${resolved}:${precise ? "precise" : "compact"}`;
  let fmt = btcFormatters.get(cacheKey);
  if (!fmt) {
    fmt = new Intl.NumberFormat(resolved, {
      minimumFractionDigits: precise ? 8 : 0,
      maximumFractionDigits: precise ? 8 : 4,
    });
    btcFormatters.set(cacheKey, fmt);
  }
  return fmt;
}

export function formatMoney(
  value: number,
  currency = "EUR",
  precise = false,
  formatLocale = DEFAULT_FORMAT_LOCALE,
) {
  const code = currency.trim().toUpperCase() || "EUR";
  if (code === "BTC") {
    return protectNumericDisplay(
      `${btcFormatter(precise, formatLocale).format(value)} BTC`,
    );
  }
  return protectNumericDisplay(
    moneyFormatter(code, precise, formatLocale).format(value),
  );
}

function pctFormatter(formatLocale: string) {
  const resolved = numberFormatLocale(formatLocale);
  let fmt = pctFormatters.get(resolved);
  if (!fmt) {
    fmt = new Intl.NumberFormat(resolved, {
      style: "percent",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    pctFormatters.set(resolved, fmt);
  }
  return fmt;
}

export function formatEur(
  value: number,
  precise = false,
  formatLocale = DEFAULT_FORMAT_LOCALE,
) {
  return formatMoney(value, "EUR", precise, formatLocale);
}

/** Compact whole-EUR labels for chart axes — e.g. 150, 10k, 1M (no decimal comma). */
export function formatEurAxisTick(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  const sign = value < 0 ? "−" : "";

  if (abs >= 1_000_000) {
    return protectNumericDisplay(`${sign}${Math.round(abs / 1_000_000)}M`);
  }
  if (abs >= 1_000) {
    return protectNumericDisplay(`${sign}${Math.round(abs / 1_000)}k`);
  }
  return protectNumericDisplay(`${sign}${Math.round(abs)}`);
}

/** Whole-EUR price labels for chart Y-axes (per-share / position price). */
export function formatEurChartAxis(
  value: number,
  formatLocale = DEFAULT_FORMAT_LOCALE,
): string {
  return formatMoneyChartAxis(value, "EUR", formatLocale);
}

/** Compact whole-unit money labels for chart Y-axes in any currency. */
export function formatMoneyChartAxis(
  value: number,
  currency = "EUR",
  formatLocale = DEFAULT_FORMAT_LOCALE,
): string {
  if (!Number.isFinite(value)) return "—";
  return protectNumericDisplay(
    moneyFormatter(currency, false, formatLocale).format(value),
  );
}

export function formatPct(value: number, formatLocale = DEFAULT_FORMAT_LOCALE) {
  return protectNumericDisplay(pctFormatter(formatLocale).format(value / 100));
}

function qtyFormatter(formatLocale: string) {
  const resolved = numberFormatLocale(formatLocale);
  let fmt = qtyFormatters.get(resolved);
  if (!fmt) {
    fmt = new Intl.NumberFormat(resolved, {
      maximumFractionDigits: 8,
      minimumFractionDigits: 0,
    });
    qtyFormatters.set(resolved, fmt);
  }
  return fmt;
}

function qtyWholeFormatter(formatLocale: string) {
  const resolved = numberFormatLocale(formatLocale);
  let fmt = qtyWholeFormatters.get(resolved);
  if (!fmt) {
    fmt = new Intl.NumberFormat(resolved, {
      maximumFractionDigits: 0,
    });
    qtyWholeFormatters.set(resolved, fmt);
  }
  return fmt;
}

export function formatQty(value: number, formatLocale = DEFAULT_FORMAT_LOCALE) {
  return protectNumericDisplay(qtyFormatter(formatLocale).format(value));
}

/** Aggregate qty totals — omit decimals when the fractional part is zero. */
export function formatQtySum(
  value: number,
  formatLocale = DEFAULT_FORMAT_LOCALE,
) {
  if (!Number.isFinite(value)) return "—";
  if (Math.abs(value - Math.round(value)) < 1e-8) {
    return protectNumericDisplay(
      qtyWholeFormatter(formatLocale).format(Math.round(value)),
    );
  }
  return protectNumericDisplay(qtyFormatter(formatLocale).format(value));
}

/**
 * Compact qty for section headers / dense chrome — fewer fraction digits than
 * table cells so long BTC totals do not overflow mobile rows.
 */
export function formatQtyCompact(
  value: number,
  formatLocale = DEFAULT_FORMAT_LOCALE,
  maxFractionDigits = 3,
) {
  if (!Number.isFinite(value)) return "—";
  if (Math.abs(value - Math.round(value)) < 1e-8) {
    return protectNumericDisplay(
      qtyWholeFormatter(formatLocale).format(Math.round(value)),
    );
  }
  const digits = Math.min(8, Math.max(0, Math.floor(maxFractionDigits)));
  return protectNumericDisplay(
    new Intl.NumberFormat(numberFormatLocale(formatLocale), {
      maximumFractionDigits: digits,
      minimumFractionDigits: 0,
    }).format(value),
  );
}

export function formatPrice(
  value: number | null | undefined,
  formatLocale = DEFAULT_FORMAT_LOCALE,
  currency = "EUR",
) {
  if (value == null) return "—";
  return formatMoney(value, currency, true, formatLocale);
}

/**
 * Unit price for a trade: at least 2 and up to 6 decimals, so a broker price
 * such as 0,750086 is not shown as 0,75.
 */
export function formatUnitPrice(
  value: number,
  currency = "EUR",
  formatLocale = DEFAULT_FORMAT_LOCALE,
): string {
  const code = currency.trim().toUpperCase() || "EUR";
  if (code === "BTC" || !Number.isFinite(value)) {
    return formatMoney(value, code, true, formatLocale);
  }
  return protectNumericDisplay(
    new Intl.NumberFormat(numberFormatLocale(formatLocale), {
      style: "currency",
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 6,
    }).format(value),
  );
}

export function formatSignedMoney(
  value: number | null | undefined,
  currency = "EUR",
  formatLocale = DEFAULT_FORMAT_LOCALE,
) {
  if (value == null) return "—";
  const formatted = formatMoney(value, currency, true, formatLocale);
  if (value > 0) return protectNumericDisplay(`+${formatted}`);
  return formatted;
}

export function formatSignedEur(
  value: number | null | undefined,
  formatLocale = DEFAULT_FORMAT_LOCALE,
) {
  return formatSignedMoney(value, "EUR", formatLocale);
}

/** Whole-unit signed amounts for compact KPI / summary strips. */
export function formatSignedMoneyCompact(
  value: number | null | undefined,
  currency = "EUR",
  formatLocale = DEFAULT_FORMAT_LOCALE,
) {
  if (value == null) return "—";
  const abs = Math.abs(value);
  const formatted = formatMoney(abs, currency, false, formatLocale);
  if (value > 0) return protectNumericDisplay(`+${formatted}`);
  if (value < 0) return protectNumericDisplay(`−${formatted}`);
  return protectNumericDisplay(formatted);
}

/** Whole-euro signed amounts for compact summary strips. */
export function formatSignedEurCompact(
  value: number | null | undefined,
  formatLocale = DEFAULT_FORMAT_LOCALE,
) {
  return formatSignedMoneyCompact(value, "EUR", formatLocale);
}

export function formatPctValue(
  value: number | null | undefined,
  formatLocale = DEFAULT_FORMAT_LOCALE,
) {
  if (value == null) return "—";
  return protectNumericDisplay(
    new Intl.NumberFormat(numberFormatLocale(formatLocale), {
      style: "percent",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value / 100),
  );
}

/**
 * One-decimal percentage *points* for KPI hints that already include a "%"
 * in the i18n string (e.g. "{pct}% of AUM"). Locale separators only — no % sign.
 * Product locales: "12,3" (European). Explicit en-US stays "12.3".
 */
export function formatPctPoints(
  value: number | null | undefined,
  formatLocale = DEFAULT_FORMAT_LOCALE,
  fractionDigits = 1,
): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return protectNumericDisplay(
    new Intl.NumberFormat(numberFormatLocale(formatLocale), {
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    }).format(value),
  );
}

/**
 * Percent points through `Intl.NumberFormat` (style percent), never `${n}%`.
 * de → `5,4 %` with U+00A0 before `%`; en → `5.4%`.
 * `signDisplay: "exceptZero"` for deltas: `+0,2 %`, `−5,4 %`, `0,0 %`.
 */
export function formatPercentPoints(
  value: number | null | undefined,
  formatLocale = DEFAULT_FORMAT_LOCALE,
  fractionDigits = 1,
  signDisplay: "auto" | "exceptZero" = "auto",
): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return protectNumericDisplay(
    new Intl.NumberFormat(numberFormatLocale(formatLocale), {
      style: "percent",
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
      signDisplay,
    }).format(value / 100),
  );
}

/** Signed delta % for Übersicht headers (one decimal, exceptZero). */
export function formatSignedDeltaPct(
  value: number | null | undefined,
  formatLocale = DEFAULT_FORMAT_LOCALE,
  fractionDigits = 1,
): string {
  return formatPercentPoints(value, formatLocale, fractionDigits, "exceptZero");
}

/** Signed whole-unit money delta via `Intl.NumberFormat` (exceptZero). */
export function formatSignedDeltaMoney(
  value: number | null | undefined,
  currency = "EUR",
  formatLocale = DEFAULT_FORMAT_LOCALE,
): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const code = currency.trim().toUpperCase() || "EUR";
  if (code === "BTC") {
    const body = new Intl.NumberFormat(numberFormatLocale(formatLocale), {
      maximumFractionDigits: 4,
      signDisplay: "exceptZero",
    }).format(value);
    return protectNumericDisplay(`${body} BTC`);
  }
  return protectNumericDisplay(
    new Intl.NumberFormat(numberFormatLocale(formatLocale), {
      style: "currency",
      currency: code,
      maximumFractionDigits: 0,
      signDisplay: "exceptZero",
    }).format(value),
  );
}

export function formatSignedPct(
  value: number | null | undefined,
  formatLocale = DEFAULT_FORMAT_LOCALE,
) {
  if (value == null) return "—";
  const abs = Math.abs(value);
  const body = new Intl.NumberFormat(numberFormatLocale(formatLocale), {
    style: "percent",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(abs / 100);
  if (value > 0) return protectNumericDisplay(`+${body}`);
  if (value < 0) return protectNumericDisplay(`−${body}`);
  return protectNumericDisplay(body);
}

function dateFormatter(formatLocale: string) {
  const resolved = numericDateFormatLocale(formatLocale);
  let fmt = dateFormatters.get(resolved);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(resolved, {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
    dateFormatters.set(resolved, fmt);
  }
  return fmt;
}

export function formatDate(
  value: string | null | undefined,
  formatLocale = DEFAULT_FORMAT_LOCALE,
) {
  if (!value) return "—";
  const parsed = new Date(`${value}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return value;
  return protectNumericDisplay(dateFormatter(formatLocale).format(parsed));
}

/**
 * Day + month only: `16.09.`, in English `16 Sep` — a dotted day with no year
 * reads as German. Dense enough for chart callouts on a 30-day tape.
 */
export function formatDateDayMonth(
  value: string | null | undefined,
  formatLocale = DEFAULT_FORMAT_LOCALE,
) {
  if (
    isEnglishFormatLocale(formatLocale) &&
    usesEuropeanDateOrder(formatLocale)
  ) {
    return formatDateDayShortMonth(value, formatLocale);
  }
  const full = formatDate(value, formatLocale);
  if (!value || full === "—" || full === value) return full;
  const noYear = full.replace(/\d{4}$/, "").replace(/[/\u00A0]+$/, "");
  return noYear || full;
}

function isEnglishFormatLocale(formatLocale: string): boolean {
  return formatLocale.trim().toLowerCase().startsWith("en");
}

/**
 * `en-DE` + dateStyle/medium is ICU-unstable (Node “30. Jul … at 14:29”
 * vs Chromium “30 Jul …, 14:29”) and hydrates badly. English uses `en-GB`
 * for day-first order; short-month tokens are pinned (Sept vs Sep).
 */
function dateTimeIntlLocale(formatLocale: string): string {
  const tag = formatLocale.trim().toLowerCase();
  if (tag.startsWith("en")) return "en-GB";
  return formatLocale.trim() || "de-DE";
}

function pinEnglishShortMonthToken(value: string): string {
  return ENGLISH_SEPT_RE.test(value) ? "Sep" : value;
}

function formatWithHydrationSafeMonths(
  formatter: Intl.DateTimeFormat,
  date: Date,
  formatLocale: string,
): string {
  if (!isEnglishFormatLocale(formatLocale)) {
    return formatter.format(date);
  }
  return formatter
    .formatToParts(date)
    .map((part) =>
      part.type === "month"
        ? pinEnglishShortMonthToken(part.value)
        : part.value,
    )
    .join("");
}

/**
 * Short month for chips / period rails. English is a frozen 3-letter table so
 * SSR (Node ICU) and the browser do not disagree on September.
 */
export function formatMonthShort(
  month: number,
  formatLocale = DEFAULT_FORMAT_LOCALE,
): string {
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    return `M${month}`;
  }
  if (isEnglishFormatLocale(formatLocale)) {
    return ENGLISH_SHORT_MONTHS[month - 1];
  }
  try {
    const intlLocale = dateTimeIntlLocale(formatLocale);
    let fmt = monthShortFormatters.get(intlLocale);
    if (!fmt) {
      fmt = new Intl.DateTimeFormat(intlLocale, { month: "short" });
      monthShortFormatters.set(intlLocale, fmt);
    }
    return fmt.format(new Date(2024, month - 1, 1));
  } catch {
    return ENGLISH_SHORT_MONTHS[month - 1];
  }
}

/**
 * Full month name for section titles (`September`). Chips and
 * period rails stay on `formatMonthShort`.
 */
export function formatMonthLong(
  month: number,
  formatLocale = DEFAULT_FORMAT_LOCALE,
): string {
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    return `M${month}`;
  }
  try {
    const intlLocale = dateTimeIntlLocale(formatLocale);
    let fmt = monthLongFormatters.get(intlLocale);
    if (!fmt) {
      fmt = new Intl.DateTimeFormat(intlLocale, { month: "long" });
      monthLongFormatters.set(intlLocale, fmt);
    }
    return fmt.format(new Date(2024, month - 1, 1));
  } catch {
    return ENGLISH_LONG_MONTHS[month - 1];
  }
}

/** Localized month + year for Explain prefills (`September 2026`). */
export function formatMonthYear(
  year: number,
  month: number,
  formatLocale = DEFAULT_FORMAT_LOCALE,
): string {
  if (!Number.isInteger(year)) {
    return `${year}-${String(month).padStart(2, "0")}`;
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    return `${year}-${String(month).padStart(2, "0")}`;
  }
  try {
    const intlLocale = dateTimeIntlLocale(formatLocale);
    let fmt = monthYearFormatters.get(intlLocale);
    if (!fmt) {
      fmt = new Intl.DateTimeFormat(intlLocale, {
        month: "long",
        year: "numeric",
      });
      monthYearFormatters.set(intlLocale, fmt);
    }
    return fmt.format(new Date(year, month - 1, 1));
  } catch {
    return `${formatMonthLong(month, formatLocale)} ${year}`;
  }
}

function dateMediumFormatter(formatLocale: string) {
  const intlLocale = dateTimeIntlLocale(formatLocale);
  let fmt = dateMediumFormatters.get(intlLocale);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(intlLocale, {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
    dateMediumFormatters.set(intlLocale, fmt);
  }
  return fmt;
}

function parseCalendarDay(value: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(`${value}T12:00:00`);
  }
  return new Date(value);
}

/**
 * Day + short month for sheet meta (Last activity, as-of).
 * en-DE “13 Aug 2026” · de-DE “13. Aug. 2026” — not compact table digits.
 */
export function formatDateMedium(
  value: string | null | undefined,
  formatLocale = DEFAULT_FORMAT_LOCALE,
) {
  if (!value) return "—";
  const parsed = parseCalendarDay(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return protectNumericDisplay(
    formatWithHydrationSafeMonths(
      dateMediumFormatter(formatLocale),
      parsed,
      formatLocale,
    ),
  );
}

function dateDayShortMonthFormatter(formatLocale: string) {
  const intlLocale = dateTimeIntlLocale(formatLocale);
  let fmt = dateDayShortMonthFormatters.get(intlLocale);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(intlLocale, {
      day: "numeric",
      month: "short",
    });
    dateDayShortMonthFormatters.set(intlLocale, fmt);
  }
  return fmt;
}

/**
 * Day and full month in a sentence (`21. Dezember` / `21 December`).
 * The year joins only when it is not `currentYear`, so an old statement
 * never reads as this year's.
 */
export function formatDateDayLongMonth(
  value: string | null | undefined,
  formatLocale = DEFAULT_FORMAT_LOCALE,
  currentYear = new Date().getFullYear(),
) {
  if (!value) return "—";
  const parsed = parseCalendarDay(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return protectNumericDisplay(
    new Intl.DateTimeFormat(dateTimeIntlLocale(formatLocale), {
      day: "numeric",
      month: "long",
      ...(parsed.getFullYear() === currentYear ? {} : { year: "numeric" }),
    }).format(parsed),
  );
}

/**
 * Next-debit label on a contract row (`8. Okt.` / `8 Oct`). No year.
 * English months use the same September pin as `formatDateMedium`.
 */
export function formatDateDayShortMonth(
  value: string | null | undefined,
  formatLocale = DEFAULT_FORMAT_LOCALE,
) {
  if (!value) return "—";
  const parsed = parseCalendarDay(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return protectNumericDisplay(
    formatWithHydrationSafeMonths(
      dateDayShortMonthFormatter(formatLocale),
      parsed,
      formatLocale,
    ),
  );
}

function dateTimeFormatter(formatLocale: string, timeZone: string) {
  const intlLocale = dateTimeIntlLocale(formatLocale);
  const cacheKey = `${intlLocale}:${timeZone}`;
  let fmt = dateTimeFormatters.get(cacheKey);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(intlLocale, {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone,
    });
    dateTimeFormatters.set(cacheKey, fmt);
  }
  return fmt;
}

/**
 * Locale-aware date + time for ISO timestamps (sync times, marks, audit).
 * Wall clock is Europe/Berlin unless a timezone is passed — same string on
 * Vercel UTC SSR and the captain’s browser. English uses `en-GB` day-first
 * order; September is pinned to “Sep” so Node ICU and Chromium match.
 * e.g. de-DE “2. Aug. 2026, 09:34” · en “2 Aug 2026, 09:34”
 */
export function formatDateTime(
  value: string | Date | null | undefined,
  formatLocale = DEFAULT_FORMAT_LOCALE,
  timeZone = DEFAULT_CAPTAIN_TIMEZONE,
): string {
  if (value == null || value === "") return "—";
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return protectNumericDisplay(
    formatWithHydrationSafeMonths(
      dateTimeFormatter(formatLocale, timeZone),
      parsed,
      formatLocale,
    ),
  );
}
