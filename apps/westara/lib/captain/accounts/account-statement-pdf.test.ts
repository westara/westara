import { describe, expect, it } from "vitest";
import {
  type AccountStatementPdfLabels,
  buildAccountStatementPdf,
} from "@/lib/captain/accounts/account-statement-pdf";
import type { AccountStatementDocument } from "@/lib/captain/accounts/account-statement-shared";

const labels: AccountStatementPdfLabels = {
  brand: "Account statement",
  confidential: "Confidential",
  personalData: "Personal data",
  generatedTemplate: "Generated {date}",
  footer: "Extract from your Westara book · Not issued by a bank · westara.io",
  footerSecondary: "For personal use · Balances follow the bookings in Westara",
  pageOf: "Page {page} of {total}",
  showingOf: "Showing {shown} of {total}",
  truncatedCsvHint: "Choose a shorter period",
  refTemplate: "Ref {ref}",
  title: "Account statement",
  opening: "Opening balance",
  closing: "Closing balance",
  inflow: "In",
  outflow: "Out",
  net: "Change",
  movements: "Bookings",
  colDate: "Date",
  colText: "Details",
  colAmount: "Amount",
  colBalance: "Balance",
  empty: "No bookings in this period",
  snapshotNote: "The balance on the account differs from this closing figure",
  importedNote:
    "An imported statement for this period has a different closing figure",
  loanPrincipal: "Remaining principal",
  loanPrincipalHint: "Recorded balance",
};

function statement(
  patch: Partial<AccountStatementDocument> = {},
): AccountStatementDocument {
  return {
    accountId: "acc-1",
    accountName: "Kontokorrent",
    accountSlug: "kontokorrent",
    currency: "EUR",
    institutionName: "VR Bank",
    ibanMasked: "DE89 ···· 3000",
    captainName: "Mia",
    periodStart: "2026-10-01",
    periodEnd: "2026-10-13",
    presentation: "ledger",
    opening: 100,
    closing: 80,
    inflow: 10,
    outflow: 30,
    net: -20,
    rows: [
      {
        date: "2026-10-01",
        text: "Pay",
        signedAmount: 10,
        balance: 110,
      },
      {
        date: "2026-10-02",
        text: "Rent",
        signedAmount: -30,
        balance: 80,
      },
    ],
    snapshotDiffers: false,
    importedClosingDiffers: false,
    loanPrincipal: null,
    ...patch,
  };
}

describe("buildAccountStatementPdf", () => {
  it("builds a ledger PDF and an empty one", async () => {
    const built = await buildAccountStatementPdf({
      statement: statement(),
      periodLabel: "01.10.2026 – 13.10.2026",
      generatedAt: new Date("2026-10-13T08:00:00Z"),
      locale: "de",
      labels,
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.build.filename).toBe(
      "westara-statement-kontokorrent-2026-10-01-2026-10-13.pdf",
    );
    const header = new Uint8Array(
      await built.build.blob.slice(0, 5).arrayBuffer(),
    );
    expect(String.fromCharCode(...header)).toBe("%PDF-");

    const empty = await buildAccountStatementPdf({
      statement: statement({
        rows: [],
        opening: 40,
        closing: 40,
        inflow: 0,
        outflow: 0,
        net: 0,
        presentation: "activity",
        loanPrincipal: 12000,
      }),
      periodLabel: "01.10.2026 – 13.10.2026",
      generatedAt: new Date("2026-10-13T08:00:00Z"),
      locale: "en",
      labels,
    });
    expect(empty.ok).toBe(true);
  });
});
