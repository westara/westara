import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  type AccountStatementPdfInput,
  buildAccountStatementPdf,
} from "@/lib/captain/accounts/account-statement-pdf";
import { buildAccountsReportPdf } from "@/lib/captain/accounts/accounts-report-pdf";
import { buildIntelligencePdf } from "@/lib/captain/ai/ai-intelligence-pdf-export";
import {
  buildHouseholdSnapshotPdf,
  householdSnapshotPdfLabelsFromCopy,
} from "@/lib/captain/bridge/household-snapshot-export";
import { buildBudgetActualsReportPdf } from "@/lib/captain/budget/budget-actuals-report-pdf";
import { buildBudgetReportPdf } from "@/lib/captain/budget/budget-report-pdf";
import { buildFleetReportPdf } from "@/lib/captain/fleet/fleet-report-pdf";
import { buildClosedReportPdf } from "@/lib/captain/reports/closed-report-pdf";
import { buildDividendsReportPdf } from "@/lib/captain/reports/dividends-report-pdf";
import { PDF_MIN_TEXT_PT } from "@/lib/captain/reports/pdf/design/pdf-tokens";
import * as demo from "@/lib/captain/reports/pdf/report-pdf-test-helpers";
import { buildRealizedReportPdf } from "@/lib/captain/reports/realized-report-pdf";
import { buildYearEndAumPdf } from "@/lib/captain/reports/year-end-aum-export";

type Copy = Record<string, string>;
type Labels<Build extends (input: never) => unknown> =
  Parameters<Build>[0] extends { labels: infer L } ? L : never;

/** Renders all eleven reports with the app's own copy and demo books. */
function reports(locale: "de" | "en" | "el" | "ru" | "pl") {
  const messages: unknown = JSON.parse(
    readFileSync(`messages/${locale}.json`, "utf8"),
  );
  const group = (path: string) => demo.demoMessageGroup(messages, path) as Copy;
  const chrome = (copy: Copy) => ({
    ...copy,
    generatedTemplate: copy.generated,
    truncatedCsvHint: copy.truncatedCsv,
    refTemplate: copy.ref,
  });
  const common = group("reports.common");
  const reportChrome = {
    brand: common.pdfBrand,
    confidential: common.pdfConfidential,
    personalData: common.pdfPersonalData,
    generatedTemplate: common.pdfGenerated,
    footer: common.pdfFooter,
    footerSecondary: common.pdfFooterSecondary,
    pageOf: common.pdfPageOf,
    showingOf: common.pdfShowingOf,
    truncatedCsvHint: common.pdfTruncatedCsv,
    refTemplate: common.pdfRef,
    daysUnit: common.days,
  };
  const base = {
    captainName: demo.DEMO_CAPTAIN,
    generatedAt: demo.DEMO_GENERATED_AT,
    locale,
  };
  const closedKpi = group("reports.closed.kpi");
  const closedCol = group("reports.closed.columns");
  const dividendCol = group("reports.dividends.columns");
  const realizedKpi = group("reports.realized.kpi");
  const realizedCol = group("reports.realized.summary");
  const years = demo.demoRealizedYears();
  const yearEnd = demo.demoYearEndRows();
  const budget = demo.demoBudgetRows();
  const budgetPdf = group("budget.pdf");
  const categoryLabels = demo.demoCategoryLabels(messages, budget);

  return {
    snapshot: () =>
      buildHouseholdSnapshotPdf(
        demo.demoSnapshotInput(locale, messages),
        householdSnapshotPdfLabelsFromCopy(
          group("familyWealth") as unknown as Parameters<
            typeof householdSnapshotPdfLabelsFromCopy
          >[0],
        ),
      ),
    accounts: () =>
      buildAccountsReportPdf({
        ...base,
        rows: demo.demoAccounts(),
        typeLabels: demo.demoTypeLabels(messages),
        labels: {
          ...chrome(group("accounts.pdf")),
          colAccount: group("accounts.table").account,
          colType: group("accounts.table").type,
          colOwner: group("accounts.table").owner,
          colHoldings: group("accounts.table").holdings,
          colEvents: group("accounts.table").events,
          colValue: group("accounts.table").value,
        } as unknown as Labels<typeof buildAccountsReportPdf>,
      }),
    statement: () =>
      buildAccountStatementPdf({
        ...base,
        statement: demo.demoStatement(),
        periodLabel: "2026",
        labels: chrome(
          group("accounts.statement.pdf"),
        ) as unknown as AccountStatementPdfInput["labels"],
      }),
    holdings: () =>
      buildFleetReportPdf({
        ...base,
        rows: demo.demoFleetRows(),
        totalAum: 372_727,
        labels: {
          ...chrome(group("fleet.pdf")),
          colSymbol: group("fleet.columns").symbol,
          colAccount: group("fleet.columns").accountName,
          colQty: group("fleet.columns").quantity,
          colMarketValue: group("fleet.columns").marketValue,
          colUnrealized: group("fleet.columns").unrealizedPnl,
          colUnrealizedPct: group("fleet.columns").unrealizedPct,
          colWeight: group("fleet.columns").weightPct,
        } as unknown as Labels<typeof buildFleetReportPdf>,
      }),
    closed: () =>
      buildClosedReportPdf({
        ...base,
        year: 2026,
        rows: demo.demoClosedRows(),
        labels: {
          ...group("reports.closed.pdf"),
          ...reportChrome,
          closes: closedKpi.closes,
          grossPnl: closedKpi.totalRealized,
          avgHold: closedKpi.avgHold,
          dividends: closedKpi.dividendsNet,
          fees: group("reports.closed.pdf").feesLine,
          colSymbol: closedCol.symbol,
          colAccount: closedCol.account,
          colClose: closedCol.closeDate,
          colDays: closedCol.holdingDays,
          colNet: closedCol.netPnl,
          colPct: closedCol.grossPnlPct,
        } as unknown as Labels<typeof buildClosedReportPdf>,
      }),
    dividends: () =>
      buildDividendsReportPdf({
        ...base,
        year: 2026,
        rows: demo.demoDividendRows(),
        labels: {
          ...group("reports.dividends.pdf"),
          ...reportChrome,
          gross: common.gross,
          withholding: common.withholding,
          colDate: dividendCol.paymentDate,
          colSymbol: dividendCol.symbol,
          colAccount: dividendCol.account,
          colGross: dividendCol.grossEur,
          colTax: dividendCol.withholdingTax,
          colNet: dividendCol.netEur,
        } as unknown as Labels<typeof buildDividendsReportPdf>,
      }),
    realized: () =>
      buildRealizedReportPdf({
        ...base,
        years,
        totals: demo.demoRealizedTotals(years),
        breakdown: demo.demoRealizedBreakdown(),
        labels: {
          ...group("reports.realized.pdf"),
          ...reportChrome,
          ...realizedKpi,
          ytdGross: realizedKpi.ytdGross?.replace("{year}", "2026"),
          ytdNet: realizedKpi.ytdNet?.replace("{year}", "2026"),
          colYear: realizedCol.year,
          colSells: realizedCol.sells,
          colWinLoss: realizedCol.winLoss,
          colGross: realizedCol.grossPnl,
          colGrossPct: realizedCol.grossPct,
          colNet: realizedCol.netPnl,
          colNetPct: realizedCol.netPct,
          colAvgHold: realizedCol.avgHold,
        } as unknown as Labels<typeof buildRealizedReportPdf>,
      }),
    yearEnd: () =>
      buildYearEndAumPdf({
        ...base,
        rows: yearEnd,
        summary: demo.demoYearEndSummary(yearEnd),
        chartSeries: yearEnd.map((row) => ({ ...row, year: String(row.year) })),
        labels: {
          ...group("reports.aum.kpi"),
          ...group("reports.aum.pdf"),
          ...reportChrome,
          colYear: common.year,
          colStocks: common.stocks,
          colBtc: common.btc,
          colCash: common.cash,
          colTaxRefund: common.taxRefund,
          colTotal: common.totalAum,
          colYoy: common.yoyPct,
        } as unknown as Labels<typeof buildYearEndAumPdf>,
      }),
    budgetPlan: () =>
      buildBudgetReportPdf({
        ...base,
        rows: budget,
        year: 2026,
        categoryLabels,
        labels: chrome(budgetPdf) as unknown as Labels<
          typeof buildBudgetReportPdf
        >,
      }),
    budgetActuals: () =>
      buildBudgetActualsReportPdf({
        ...base,
        rows: budget,
        period: { year: 2026, month: null },
        categoryLabels,
        labels: {
          ...chrome(budgetPdf),
          ...group("budget.actualsPdf"),
        } as unknown as Labels<typeof buildBudgetActualsReportPdf>,
      }),
    ai: () =>
      buildIntelligencePdf({
        ...base,
        kind: "stock",
        stocks: demo.demoStocks(),
      }),
  };
}

/** A letter each script needs, so a missing font subset cannot hide. */
const SCRIPT = {
  de: /[äöü]/,
  en: /[a-z]/,
  el: /[ά-ώ]/,
  ru: /[а-я]/,
  pl: /[ąęłśż]/,
};
const IBAN = /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,}/;

describe.each(["de", "en", "el", "ru", "pl"] as const)("%s PDFs", (locale) => {
  it("render all eleven reports readable and complete", async () => {
    const built = Object.entries(reports(locale));
    expect(built).toHaveLength(11);
    for (const [name, build] of built) {
      const result = await build();
      expect(result.ok, name).toBe(true);
      if (!result.ok) continue;
      const pages = await demo.readPdfText(result.build.blob);
      expect(pages.length, name).toBeGreaterThan(0);
      for (const { text, minSize } of pages) {
        expect(text, `${name}: missing glyph`).not.toContain("\uFFFD");
        expect(text, `${name}: em dash`).not.toContain("—");
        expect(text, `${name}: open placeholder`).not.toMatch(/\{\w+\}/);
        expect(text, `${name}: broken value`).not.toMatch(/undefined|NaN/);
        expect(text, `${name}: full IBAN`).not.toMatch(IBAN);
        expect(minSize, name).toBeGreaterThanOrEqual(PDF_MIN_TEXT_PT);
        // The last page carries content, not only header and footer.
        expect(text.split("\n").length, `${name}: thin page`).toBeGreaterThan(
          15,
        );
      }
      expect(pages.map((page) => page.text).join("\n"), name).toMatch(
        SCRIPT[locale],
      );
    }
  });
});

describe("year-end wealth PDF", () => {
  it("prints the tax refund as a column, never as part of the total", async () => {
    const result = await reports("en").yearEnd();
    if (!result.ok) throw new Error(result.error.message);
    const pages = await demo.readPdfText(result.build.blob);
    const text = pages.map((page) => page.text).join("\n");
    expect(text.match(/Tax refund/g)).toHaveLength(1);
    // A gap row would mean the refund was counted into the total.
    expect(text).not.toMatch(/^Other$/m);
  });
});
