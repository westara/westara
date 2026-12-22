import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { CASH_WITHDRAWAL_LOGBOOK_REF_PREFIX } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import {
  applyLogbookListPatch,
  EMPTY_LOGBOOK_FILTER_TOTALS,
  LOGBOOK_CASH_ACCOUNT_REF_PREFIX,
  type LogbookListResult,
  type LogbookRow,
  logbookRowMatchesFilters,
} from "@/lib/captain/reports/logbook-shared";
import { logbookTypeCashFlow } from "@/lib/captain/reports/logbook-summary-strip-shared";

function row(
  overrides: Partial<LogbookRow> & Pick<LogbookRow, "id">,
): LogbookRow {
  return {
    transactionDate: "2026-09-14",
    transactionType: "transfer_in",
    symbol: "EUR",
    name: "Bargeldautomat",
    quantity: 1000,
    price: 1,
    amountEur: 1000,
    fee: null,
    tax: null,
    currency: "EUR",
    accountId: "bargeld-1",
    accountName: "Bargeld",
    accountColor: null,
    accountType: "bank_cash",
    exchange: null,
    notes: null,
    externalRef: "atm:wd-1",
    ...overrides,
  };
}

function emptyList(): LogbookListResult {
  return {
    rows: [],
    totalCount: 0,
    page: 1,
    pageSize: 25,
    pageCount: 1,
    filterTotals: EMPTY_LOGBOOK_FILTER_TOTALS,
  };
}

describe("unscoped cash and ATM rows", () => {
  it("uses the cash-withdrawal ref prefix", () => {
    expect(LOGBOOK_CASH_ACCOUNT_REF_PREFIX).toBe(
      CASH_WITHDRAWAL_LOGBOOK_REF_PREFIX,
    );
  });

  it("hides Bargeld and atm: rows on the unscoped tape", () => {
    const atm = row({ id: "atm-1" });
    const pocket = row({
      id: "pocket-1",
      name: "Einlage",
      externalRef: null,
      amountEur: 40,
    });
    const depotCash = row({
      id: "depot-eur",
      accountId: "depot-1",
      accountName: "Depot",
      accountType: "bank_portfolio",
      name: "EUR",
      externalRef: "order-88",
      amountEur: 250,
    });

    expect(logbookRowMatchesFilters(atm, {})).toBe(false);
    expect(logbookRowMatchesFilters(pocket, {})).toBe(false);
    expect(logbookRowMatchesFilters(depotCash, {})).toBe(true);
    expect(
      logbookRowMatchesFilters(
        row({ id: "spaced", externalRef: " ATM:9 " }),
        {},
      ),
    ).toBe(false);
    expect(logbookRowMatchesFilters(atm, { query: "bargeldautomat" })).toBe(
      false,
    );
  });

  it("keeps those rows when the Bargeld account is filtered", () => {
    const atm = row({ id: "atm-1" });
    expect(logbookRowMatchesFilters(atm, { accountIds: ["bargeld-1"] })).toBe(
      true,
    );
    expect(
      logbookRowMatchesFilters(atm, {
        accountIds: ["depot-1", "bargeld-1"],
      }),
    ).toBe(true);
    expect(logbookRowMatchesFilters(atm, { accountIds: ["depot-1"] })).toBe(
      false,
    );
  });

  it("still shows a cash opening when that type is filtered explicitly", () => {
    const opening = row({
      id: "open-1",
      transactionType: "opening_balance",
      name: "Bargeld",
      externalRef: null,
      amountEur: 80,
    });
    expect(logbookRowMatchesFilters(opening, {})).toBe(false);
    expect(
      logbookRowMatchesFilters(opening, {
        transactionTypes: ["opening_balance"],
      }),
    ).toBe(true);
    expect(
      logbookRowMatchesFilters(row({ id: "atm-1" }), {
        transactionTypes: ["opening_balance", "transfer_in"],
      }),
    ).toBe(false);
  });

  it("leaves strip totals unchanged for a hidden ATM row and includes it on Bargeld", () => {
    const atm = row({ id: "atm-1", amountEur: 1000 });
    const hidden = applyLogbookListPatch(
      emptyList(),
      { op: "upsert", row: atm },
      {},
    );
    expect(hidden.rows).toHaveLength(0);
    expect(hidden.totalCount).toBe(0);
    expect(hidden.filterTotals.totalAmountEur).toBe(0);
    expect(hidden.filterTotals.byType).toEqual([]);
    expect(logbookTypeCashFlow(hidden.filterTotals.byType).transferInEur).toBe(
      0,
    );

    const visible = applyLogbookListPatch(
      emptyList(),
      { op: "upsert", row: atm },
      { accountIds: ["bargeld-1"] },
    );
    expect(visible.rows.map((entry) => entry.id)).toEqual(["atm-1"]);
    expect(visible.totalCount).toBe(1);
    expect(visible.filterTotals.totalAmountEur).toBe(1000);
    expect(logbookTypeCashFlow(visible.filterTotals.byType).transferInEur).toBe(
      1000,
    );

    const depot = applyLogbookListPatch(
      emptyList(),
      {
        op: "upsert",
        row: row({
          id: "depot-eur",
          accountId: "depot-1",
          accountType: "bank_portfolio",
          externalRef: "order-88",
          amountEur: 250,
        }),
      },
      {},
    );
    expect(depot.totalCount).toBe(1);
    expect(depot.filterTotals.totalAmountEur).toBe(250);
  });

  it("applies the same hide in the query that builds strip totals", () => {
    const source = readFileSync(
      path.join(process.cwd(), "lib/captain/reports/logbook.ts"),
      "utf8",
    );
    expect(source).toContain("logbookUnscopedCashAccountHide");
    expect(source).toContain("LOGBOOK_CASH_ACCOUNT_TYPE");
    expect(source).toContain("logbookCashAccountRefLikePattern");
  });
});
