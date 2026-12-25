import { describe, expect, it } from "vitest";

import {
  formatDate,
  formatDateDayLongMonth,
  formatDateDayMonth,
  formatDateDayShortMonth,
  formatDateMedium,
  formatDateTime,
  formatEur,
  formatEurAxisTick,
  formatEurChartAxis,
  formatMoney,
  formatMoneyChartAxis,
  formatMonthLong,
  formatMonthShort,
  formatMonthYear,
  formatPctPoints,
  formatPctValue,
  formatPercentPoints,
  formatPrice,
  formatQty,
  formatQtyCompact,
  formatSignedEur,
  formatSignedEurCompact,
  formatSignedMoney,
  formatSignedMoneyCompact,
  formatSignedPct,
  formatUnitPrice,
  protectNumericDisplay,
} from "@/lib/captain/core/formatters";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";

describe("EUR chart axis formatters", () => {
  it("formatEurAxisTick uses whole numbers without decimal comma", () => {
    expect(formatEurAxisTick(1500)).toBe("2k");
    expect(formatEurAxisTick(1_500_000)).toBe("2M");
    expect(formatEurAxisTick(234.56)).toBe("235");
    expect(formatEurAxisTick(-950)).toBe("−\u2060950");
    expect(formatEurAxisTick(-1500)).toBe("−\u20602k");
  });

  it("formatEurChartAxis rounds to whole euros", () => {
    const de = formatLocaleForUiLocale("de");
    expect(formatEurChartAxis(123.45, de)).toBe("123 €");
    expect(formatEurChartAxis(97234.56, de)).toMatch(/97\.?235\s*€/);
    expect(formatEurChartAxis(Number.NaN, de)).toBe("—");
  });

  it("formatMoneyChartAxis uses the requested currency", () => {
    const en = formatLocaleForUiLocale("en");
    expect(formatMoneyChartAxis(5000, "USD", en)).toMatch(/5,000/);
    expect(formatMoneyChartAxis(Number.NaN, "CHF", en)).toBe("—");
  });
});

describe("locale-aware money formatters", () => {
  it("formats EUR with German separators in DE and English separators in EN", () => {
    const de = formatLocaleForUiLocale("de");
    const en = formatLocaleForUiLocale("en");

    expect(formatEur(1234.5, true, de)).toMatch(/1\.234,50/);
    expect(formatEur(1234.5, true, en)).toMatch(/1,234\.50/);
  });

  it("keeps an explicit en-US escape hatch", () => {
    expect(formatEur(1234.5, true, "en-US")).toMatch(/1,234\.50/);
  });

  it("formats profile-base USD and signed USD", () => {
    const de = formatLocaleForUiLocale("de");
    expect(formatMoney(1234.5, "USD", true, de)).toMatch(/1\.234,50/);
    expect(formatMoney(1234.5, "USD", true, de)).toMatch(/\$|USD|US\$/);
    expect(formatSignedMoney(50, "USD", de)).toMatch(/^\+/);
    expect(formatSignedMoney(-50, "USD", de)).toMatch(/−|-/);
    const compactUsd = formatSignedMoneyCompact(391044, "USD", de);
    expect(compactUsd).toMatch(/^\+/);
    expect(compactUsd).toMatch(/\$|USD|US\$/);
    expect(compactUsd).not.toMatch(/€/);
    expect(formatPrice(12.5, de, "USD")).toMatch(/\$|USD|US\$/);
    expect(formatPrice(12.5, de, "USD")).not.toMatch(/€/);
  });

  it("formats BTC base without treating it as a fiat ISO code", () => {
    const en = formatLocaleForUiLocale("en");
    expect(formatMoney(0.01234567, "BTC", true, en)).toMatch(/BTC/);
    expect(formatMoney(0.01234567, "BTC", true, en)).toMatch(/0.01234567/);
  });

  it("keeps sign and currency on one unbreakable token", () => {
    const de = formatLocaleForUiLocale("de");
    const signed = formatSignedEur(-1234.5, de);
    const compact = formatSignedEurCompact(-50, de);
    // No regular space that allows a soft wrap
    expect(signed).not.toMatch(/ /);
    expect(compact).not.toMatch(/ /);
    // Word joiner after sign
    expect(signed).toContain("\u2060");
    expect(compact.startsWith("−\u2060") || compact.includes("−\u2060")).toBe(
      true,
    );
    expect(protectNumericDisplay("+1 234")).toBe("+\u20601\u00A0234");
    expect(protectNumericDisplay(protectNumericDisplay("+1 234"))).toBe(
      "+\u20601\u00A0234",
    );
  });

  it("formats percent with locale decimal separators", () => {
    const de = formatLocaleForUiLocale("de");
    const en = formatLocaleForUiLocale("en");
    expect(formatPctValue(12.5, de)).toMatch(/12,50/);
    expect(formatPctValue(12.5, en)).toMatch(/12\.50/);
    expect(formatSignedPct(-3.1, de)).toContain("−");
    expect(formatSignedPct(3.1, en)).toContain("+");
  });

  it("formatPctPoints is one-decimal points without % (KPI hints)", () => {
    const de = formatLocaleForUiLocale("de");
    const en = formatLocaleForUiLocale("en");
    expect(formatPctPoints(12.34, de)).toBe("12,3");
    expect(formatPctPoints(12.34, en)).toBe("12.3");
    expect(formatPctPoints(Number.NaN, en)).toBe("—");
  });

  it("keeps a DE decimal comma on sleeve weights (not 595%)", () => {
    const de = formatLocaleForUiLocale("de");
    expect(formatPctPoints(59.5, de)).toBe("59,5");
    expect(formatPctPoints(1.3, de)).toBe("1,3");
    expect(formatPctPoints(39.2, de)).toBe("39,2");
    expect(`${formatPctPoints(59.5, de)}%`).toBe("59,5%");
    expect(`${formatPctPoints(1.3, de)}%`).toBe("1,3%");
    expect(`${formatPctPoints(39.2, de)}%`).toBe("39,2%");
  });

  it("formatDate localizes ISO calendar days for cash as-of hints", () => {
    const de = formatLocaleForUiLocale("de");
    const en = formatLocaleForUiLocale("en");
    // Product locales: DD.MM.YYYY for both EN and DE
    expect(formatDate("2026-03-15", de)).toMatch(/15\.03\.2026|15\.3\.2026/);
    expect(formatDate("2026-03-15", en)).toMatch(/15\.03\.2026|15\.3\.2026/);
    expect(formatDate("2026-03-15", "en-US")).toMatch(
      /03\/15\/2026|3\/15\/2026/,
    );
    expect(formatDate(null, de)).toBe("—");
  });

  it("formatDateDayMonth drops the year from numeric dates", () => {
    const de = formatLocaleForUiLocale("de");
    const en = formatLocaleForUiLocale("en");
    expect(formatDateDayMonth("2026-03-15", de)).toMatch(/15\.03\.?/);
    expect(formatDateDayMonth("2026-03-15", de)).not.toMatch(/2026/);
    expect(formatDateDayMonth("2026-03-15", en)).toMatch(/15\.03\.?/);
    expect(formatDateDayMonth("2026-03-15", en)).not.toMatch(/2026/);
    expect(formatDateDayMonth("2026-03-15", "en-US")).toMatch(/03\/15|3\/15/);
    expect(formatDateDayMonth("2026-03-15", "en-US")).not.toMatch(/2026/);
    expect(formatDateDayMonth(null, de)).toBe("—");
  });

  it("formatDateDayShortMonth is a compact day and short month", () => {
    const de = formatLocaleForUiLocale("de");
    const en = formatLocaleForUiLocale("en");
    expect(formatDateDayShortMonth("2026-10-08", de)).toMatch(/8\.\s*Okt/i);
    expect(formatDateDayShortMonth("2026-10-08", de)).not.toMatch(/2026/);
    expect(formatDateDayShortMonth("2026-10-08", en)).toMatch(/8\s+Oct/i);
    expect(formatDateDayShortMonth("2026-10-08", en)).not.toMatch(/2026/);
    expect(formatDateDayShortMonth("2026-09-08", en)).toMatch(/8\s+Sep/);
    expect(formatDateDayShortMonth("2026-09-08", en)).not.toMatch(/Sept/);
    expect(formatDateDayShortMonth(null, de)).toBe("—");
  });

  it("formatDateMedium uses day + short month for sheet meta", () => {
    const de = formatLocaleForUiLocale("de");
    const en = formatLocaleForUiLocale("en");
    expect(formatDateMedium("2026-03-15", en)).toMatch(/15.*Mar.*2026/i);
    expect(formatDateMedium("2026-03-15", de)).toMatch(/15.*Mär.*2026/i);
    expect(formatDateMedium(null, en)).toBe("—");
  });

  it("pins English September so Node ICU and Chromium hydrate the same", () => {
    const en = formatLocaleForUiLocale("en");
    expect(en).toBe("en-DE");
    expect(formatMonthShort(9, en)).toBe("Sep");
    expect(formatMonthShort(9, "en-GB")).toBe("Sep");
    expect(formatMonthShort(1, en)).toBe("Jan");
    expect(formatMonthShort(9, "de-DE")).toMatch(/Sep/i);
    expect(formatMonthShort(0, en)).toBe("M0");
    expect(formatDateMedium("2026-09-01", en)).toMatch(/1\s+Sep\s+2026/);
    expect(formatDateMedium("2026-09-01", en)).not.toMatch(/Sept/);
  });

  it("formatMonthYear localizes month and year", () => {
    const de = formatLocaleForUiLocale("de");
    expect(formatMonthYear(2026, 9, de)).toBe("September 2026");
    expect(formatMonthYear(2026, 8, "en-DE")).toBe("August 2026");
  });

  it("formatMonthLong uses the full month name for headlines", () => {
    const de = formatLocaleForUiLocale("de");
    const en = formatLocaleForUiLocale("en");
    expect(formatMonthLong(9, de)).toBe("September");
    expect(formatMonthLong(9, en)).toBe("September");
    expect(formatMonthLong(9, "de-DE")).toBe("September");
    expect(formatMonthLong(3, de)).toBe("März");
    expect(formatMonthLong(3, en)).toBe("March");
    expect(formatMonthLong(0, en)).toBe("M0");
  });

  it("formats English quantities with English separators", () => {
    const en = formatLocaleForUiLocale("en");
    expect(formatQty(1000, en)).toBe(formatQty(1000, en));
    expect(formatQty(1000, en)).toMatch(/1,000/);
  });
});

describe("formatQtyCompact", () => {
  it("caps fraction digits for dense chrome", () => {
    const en = formatLocaleForUiLocale("en");
    expect(formatQtyCompact(2.23663479, en, 3)).toBe("2.237");
    expect(formatQtyCompact(3, en, 3)).toBe("3");
    expect(formatQtyCompact(Number.NaN, en)).toBe("—");
  });
});

describe("formatDateTime", () => {
  it("formats ISO timestamps with locale medium date + short time", () => {
    const de = formatLocaleForUiLocale("de");
    const en = formatLocaleForUiLocale("en");
    const iso = "2026-08-02T07:34:58.000Z";
    const deLabel = formatDateTime(iso, de);
    const enLabel = formatDateTime(iso, en);
    expect(deLabel).not.toBe("—");
    expect(enLabel).not.toBe("—");
    expect(deLabel).toMatch(/2026/);
    expect(enLabel).toMatch(/2026/);
    expect(enLabel).toMatch(/Aug/i);
    expect(enLabel).toMatch(/09:34/);
    expect(enLabel).not.toMatch(/\bat\b/i);
    expect(enLabel).not.toMatch(/\d+\.\s+[A-Za-z]/);
    expect(formatDateTime(null, de)).toBe("—");
    expect(formatDateTime("not-a-date", en)).toBe("—");
  });
});

describe("formatDateDayLongMonth", () => {
  it("names the month and adds the year only for another year", () => {
    expect(formatDateDayLongMonth("2026-12-21", "de-DE", 2026)).toBe(
      "21.\u00a0Dezember",
    );
    expect(formatDateDayLongMonth("2025-12-31", "de-DE", 2026)).toBe(
      "31.\u00a0Dezember\u00a02025",
    );
    expect(formatDateDayLongMonth("2026-12-21", "en-GB", 2026)).toBe(
      "21\u00a0December",
    );
    expect(formatDateDayLongMonth(null, "de-DE", 2026)).toBe("—");
  });
});

describe("Showcase numbers follow the UI locale (card 353720773)", () => {
  const plain = (value: string) => value.replace(/[\u00a0\u202f]/g, " ");

  it("shows the EN Allokation total and weight with English separators (€129,500, 62.7%)", () => {
    const en = formatLocaleForUiLocale("en");
    expect(plain(formatEur(129500, false, en))).toBe("€129,500");
    expect(plain(formatPercentPoints(62.7, en))).toBe("62.7%");
  });

  it("keeps German formats in DE", () => {
    const de = formatLocaleForUiLocale("de");
    expect(plain(formatEur(129500, false, de))).toBe("129.500 €");
    expect(plain(formatPercentPoints(62.7, de))).toBe("62,7 %");
  });

  it.each([
    ["fr", "129 500 €", "62,7 %"],
    ["es", "129.500 €", "62,7 %"],
    ["nl", "€ 129.500", "62,7%"],
    ["it", "129.500 €", "62,7%"],
    ["pl", "129 500 €", "62,7%"],
  ] as const)("formats %s per its own Intl locale", (ui, money, pct) => {
    const tag = formatLocaleForUiLocale(ui);
    expect(plain(formatEur(129500, false, tag))).toBe(money);
    expect(plain(formatPercentPoints(62.7, tag))).toBe(pct);
  });
});

describe("formatUnitPrice", () => {
  it("keeps up to 6 price decimals and at least 2", () => {
    const de = formatLocaleForUiLocale("de");
    expect(formatUnitPrice(0.750086, "EUR", de)).toMatch(/^0,750086\s?€$/);
    expect(formatUnitPrice(0.7501, "EUR", de)).toMatch(/^0,7501\s?€$/);
    expect(formatUnitPrice(110.5, "EUR", de)).toMatch(/^110,50\s?€$/);
    expect(formatUnitPrice(0.12345678, "EUR", de)).toMatch(/^0,123457\s?€$/);
  });
});
