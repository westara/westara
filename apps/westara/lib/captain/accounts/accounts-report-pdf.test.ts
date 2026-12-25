import { describe, expect, it } from "vitest";
import {
  type AccountsReportPdfLabels,
  buildAccountsReportPdf,
  rankAccountsForPdf,
  summarizeAccountsForPdf,
} from "@/lib/captain/accounts/accounts-report-pdf";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";

const labels: AccountsReportPdfLabels = {
  brand: "Portfolio report",
  confidential: "Confidential",
  personalData: "Personal data",
  generatedTemplate: "Generated {date}",
  footer: "Private · westara.io",
  footerSecondary: "For personal use only",
  pageOf: "Page {page} of {total}",
  showingOf: "Showing {shown} of {total}",
  truncatedCsvHint: "Full list in CSV",
  refTemplate: "Ref {ref}",
  title: "Accounts",
  heroLabel: "Total AUM",
  accounts: "Accounts",
  holdings: "Holdings",
  events: "Events",
  cash: "Cash",
  equities: "Equities",
  btc: "BTC",
  compositionTitle: "Treasury composition",
  detailTitle: "Accounts",
  colAccount: "Account",
  colType: "Type",
  colOwner: "Owner",
  colHoldings: "Holdings",
  colEvents: "Events",
  colValue: "Value",
  colCurrency: "Ccy",
};

function sampleAccount(
  overrides: Partial<AccountSettingsRow> = {},
): AccountSettingsRow {
  return {
    id: "acct-1",
    name: "Brokerage",
    slug: "brokerage",
    accountType: "bank_portfolio",
    nativeCurrency: "EUR",
    ownerLabel: "Max",
    attribution: "mine",
    color: null,
    connectionStatus: "disconnected",
    isActive: true,
    iban: null,
    ibanLast4: null,
    hasStoredFullIban: false,
    institutionName: "VR Bank",
    externalRef: null,
    network: null,
    notes: null,
    positionCount: 4,
    btcQuantity: 0,
    totalValue: 50_000,
    costBasisBase: 40_000,
    transactionCount: 12,
    netFlowEur: 1000,
    cashValue: 5_000,
    btcValue: 10_000,
    equitiesValue: 35_000,
    ...overrides,
  };
}

describe("summarizeAccountsForPdf", () => {
  it("sums treasury and activity metrics", () => {
    const summary = summarizeAccountsForPdf([
      sampleAccount(),
      sampleAccount({
        id: "2",
        totalValue: 10_000,
        positionCount: 1,
        transactionCount: 2,
        cashValue: 10_000,
        btcValue: 0,
        equitiesValue: 0,
      }),
    ]);
    expect(summary.count).toBe(2);
    expect(summary.totalValue).toBe(60_000);
    expect(summary.holdings).toBe(5);
    expect(summary.events).toBe(14);
    expect(summary.cashValue).toBe(15_000);
    expect(summary.equitiesValue).toBe(35_000);
    expect(summary.btcValue).toBe(10_000);
  });

  it("counts Actuals as events for cash and logbook for depot", () => {
    const summary = summarizeAccountsForPdf([
      sampleAccount({
        accountType: "bank_cash",
        transactionCount: 1,
        actualsCount: 40,
        positionCount: 0,
      }),
      sampleAccount({
        id: "2",
        transactionCount: 5,
        actualsCount: 9,
      }),
    ]);
    expect(summary.events).toBe(45);
  });
});

describe("rankAccountsForPdf", () => {
  it("orders by total value and truncates", () => {
    const rows = [
      sampleAccount({ id: "a", name: "A", totalValue: 100 }),
      sampleAccount({ id: "b", name: "B", totalValue: 300 }),
      sampleAccount({ id: "c", name: "C", totalValue: 200 }),
    ];
    const ranked = rankAccountsForPdf(rows, 2);
    expect(ranked.rows.map((r) => r.name)).toEqual(["B", "C"]);
    expect(ranked.truncated).toBe(true);
    expect(ranked.total).toBe(3);
  });
});

describe("buildAccountsReportPdf", () => {
  it("builds a PDF for account rows", async () => {
    const result = await buildAccountsReportPdf({
      rows: [
        sampleAccount(),
        sampleAccount({
          id: "cash-1",
          name: "Cash",
          accountType: "bank_cash",
          totalValue: 8_000,
          equitiesValue: 0,
          cashValue: 8_000,
          btcValue: 0,
        }),
      ],
      typeLabels: {
        bank_portfolio: "Bank Portfolio",
        bank_cash: "Bank Cash",
      },
      locale: "en",
      labels,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.build.filename).toMatch(/^accounts-.*\.pdf$/);
    expect(result.build.byteLength).toBeGreaterThan(500);
    expect(result.meta.kind).toBe("accounts");
  });

  it("rejects empty rows", async () => {
    const result = await buildAccountsReportPdf({
      rows: [],
      typeLabels: {},
      locale: "en",
      labels,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("empty_rows");
  });
});
