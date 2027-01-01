import { describe, expect, it } from "vitest";

import {
  formatOverviewFactNumber,
  overviewInboxDay,
} from "@/lib/captain/ai/overview-insights-copy-shared";
import { formatCashCardDay } from "@/lib/captain/bridge/bridge-cash-card-state-shared";
import { formatBudgetInboxDayMeta } from "@/lib/captain/budget/budget-inbox-payee-display-shared";
import { contractSplitDisplayName } from "@/lib/captain/contracts/contracts-shared";
import { formatDateDayMonth } from "@/lib/captain/core/formatters";
import { fleetReconcileQuantityHint } from "@/lib/captain/fleet/fleet-reconcile-quantity-hint-shared";
import { formatFundamentalsMetric } from "@/lib/captain/fundamentals/fundamentals-shared";
import { formatLogbookImportPreviewSummary } from "@/lib/captain/import/import-copy-loader";
import { formatImportCashBalanceUpdatedForLocale } from "@/lib/captain/import/import-copy-server";
import { formatBtcQuantityAsSats } from "@/lib/captain/reports/logbook-btc-opening-shared";
import { formatLogbookBulkPatchTooManyForLocale } from "@/lib/captain/reports/logbook-copy-server";
import { reportPdfFormatPct } from "@/lib/captain/reports/pdf/report-pdf-shared";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";

/**
 * ICU `en-DE` prints plain numbers and % with German separators (`86,8 %`,
 * `1.234`). Everything an English captain reads goes through
 * `numberFormatLocale`, and a day without its year reads `28 Dec`.
 */
const en = formatLocaleForUiLocale("en");
const de = formatLocaleForUiLocale("de");
const plain = (text: string) =>
  text.replace(/\u2060/g, "").replace(/[\u00A0\u202F]/g, " ");

describe("English UI numbers", () => {
  const week = {
    kind: "week_spend_composition" as const,
    values: { pct: -86.8 },
  };

  it("writes the weekly spending change as 86.8%", () => {
    const number = (formatLocale: string) =>
      plain(formatOverviewFactNumber(week, { currency: "EUR", formatLocale }));
    expect(number(en)).toBe("86.8%");
    expect(number(de)).toBe("86,8 %");
  });

  it("groups counts and quantities with a comma", () => {
    const echo = (_key: string, values?: Record<string, unknown>) =>
      JSON.stringify(values);
    const summary = (formatLocale: string) =>
      formatLogbookImportPreviewSummary(
        echo as never,
        1234,
        1200,
        34,
        2,
        formatLocale,
      );
    expect(summary(en)).toContain('"total":"1,234"');
    expect(summary(de)).toContain('"total":"1.234"');

    const hint = fleetReconcileQuantityHint(echo as never, en, {
      fleetQuantity: 1234.5,
      logbookNetQuantity: 1000,
      hasLogbookEvents: true,
    });
    expect(hint?.message).toContain('"fleetQuantity":"1,234.5"');

    expect(formatLogbookBulkPatchTooManyForLocale("en", 1500, 1000)).toContain(
      "1,500",
    );
    expect(formatImportCashBalanceUpdatedForLocale("en", 1234.5)).toContain(
      "1,234.5",
    );
    expect(formatBtcQuantityAsSats(1.5, en)).toBe("150,000,000 sats");
    expect(formatBtcQuantityAsSats(1.5, de)).toBe("150.000.000 sats");
  });

  it("keeps the decimal point in ratios, names and PDF percentages", () => {
    expect(formatFundamentalsMetric("peTtm", 28.41, en)).toBe("28.4");
    expect(contractSplitDisplayName("Apple", 2.99, en)).toBe("Apple · 2.99");
    expect(plain(reportPdfFormatPct(5.4, "en"))).toBe("+5.4%");
    expect(plain(reportPdfFormatPct(5.4, "de"))).toBe("+5,4 %");
  });
});

describe("English UI days without a year", () => {
  it("reads 28 Dec in English and stays 28.12. in German", () => {
    const day = "2026-12-28";
    for (const format of [
      formatDateDayMonth,
      formatCashCardDay,
      formatBudgetInboxDayMeta,
    ]) {
      expect(plain(format(day, en)), format.name).toBe("28 Dec");
      expect(plain(format(day, de)), format.name).toBe("28.12.");
    }
  });

  it("uses the same day in the insights inbox", () => {
    const now = Date.parse("2026-12-28T12:00:00Z");
    const label = (formatLocale: string) => {
      const day = overviewInboxDay(
        "2026-12-02T12:00:00Z",
        now,
        "Europe/Berlin",
        formatLocale,
      );
      return day.kind === "date" ? plain(day.label) : day.kind;
    };
    expect(label(en)).toBe("2 Dec");
    expect(label(de)).toBe("02.12.");
  });
});
