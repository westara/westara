import { describe, expect, it } from "vitest";

import type { AccountStatementRow } from "@/lib/captain/budget/budget-statement-shared";
import {
  accountStatementClosingMeta,
  buildAccountStatementGapLine,
  buildAccountStatementTrustLine,
  formatAccountStatementPeriodLabel,
  latestStatementByAccountId,
  selectStatementForPeriod,
  statementStatusLabel,
} from "@/lib/captain/budget/budget-statement-shared";

const copy = {
  label: "Statement check",
  balanced: "Balanced",
  gap: (delta: string) => `Off by ${delta}`,
  unknownNoBalances: "No balances in file",
  unknownPartial: "Partial",
  unknownMulti: "Multi",
  unknownCurrency: "Currency",
  unknownEmpty: "Empty",
  periodLine: (period: string, status: string) => `${period} · ${status}`,
  lastImport: "Last import",
};

function row(
  partial: Partial<AccountStatementRow> & Pick<AccountStatementRow, "id">,
): AccountStatementRow {
  return {
    accountId: null,
    periodStart: null,
    periodEnd: null,
    openingBalance: null,
    closingBalance: null,
    currency: "EUR",
    source: "camt",
    integrityStatus: "balanced",
    integrityDelta: 0,
    signedTxSum: 0,
    txCount: 0,
    iban: null,
    multiStatement: false,
    fileLabel: null,
    createdAt: "2026-03-15T12:00:00.000Z",
    ...partial,
  };
}

describe("accountStatementClosingMeta", () => {
  it("prefers period end and finite closing", () => {
    expect(
      accountStatementClosingMeta({
        closingBalance: 1922.16,
        periodStart: "2026-03-01",
        periodEnd: "2026-03-31",
        createdAt: "2026-04-01T00:00:00.000Z",
      }),
    ).toEqual({ closing: 1922.16, asOfDate: "2026-03-31" });
  });

  it("falls back to created day when no period", () => {
    expect(
      accountStatementClosingMeta({
        closingBalance: null,
        periodStart: null,
        periodEnd: null,
        createdAt: "2026-07-10T12:00:00.000Z",
      }),
    ).toEqual({ closing: null, asOfDate: "2026-07-10" });
  });
});

describe("formatAccountStatementPeriodLabel", () => {
  it("formats same-month range as short month year", () => {
    const label = formatAccountStatementPeriodLabel(
      {
        periodStart: "2026-03-01",
        periodEnd: "2026-03-31",
        createdAt: "2026-04-01T00:00:00.000Z",
      },
      "en-US",
    );
    expect(label).toMatch(/Mar/);
    expect(label).toContain("2026");
  });

  it("falls back to created month", () => {
    const label = formatAccountStatementPeriodLabel(
      {
        periodStart: null,
        periodEnd: null,
        createdAt: "2026-07-10T00:00:00.000Z",
      },
      "en-US",
    );
    expect(label).toMatch(/Jul/);
  });
});

describe("buildAccountStatementTrustLine", () => {
  it("builds calm period · status line", () => {
    const line = buildAccountStatementTrustLine(
      row({
        id: "1",
        periodStart: "2026-01-01",
        periodEnd: "2026-01-31",
        integrityStatus: "balanced",
      }),
      copy,
      "en-US",
    );
    expect(line).toContain("·");
    expect(line).toContain("Balanced");
  });

  it("shows gap delta", () => {
    const label = statementStatusLabel("gap", 42, copy, "en-US");
    expect(label.startsWith("Off by")).toBe(true);
    expect(label).toMatch(/42/);
  });
});

describe("buildAccountStatementGapLine", () => {
  it("returns null when balanced", () => {
    expect(
      buildAccountStatementGapLine(
        row({
          id: "1",
          integrityStatus: "balanced",
          periodStart: "2026-07-01",
          periodEnd: "2026-07-31",
        }),
        "en-US",
        (period, delta) => `${period}: off by ${delta}`,
      ),
    ).toBeNull();
  });

  it("builds plain-language gap line with period and delta", () => {
    const line = buildAccountStatementGapLine(
      row({
        id: "1",
        integrityStatus: "gap",
        integrityDelta: 42,
        periodStart: "2026-07-01",
        periodEnd: "2026-07-31",
      }),
      "en-US",
      (period, delta) =>
        `Bank statement ${period}: off by ${delta} — opening + txs ≠ closing`,
    );
    expect(line).toContain("Jul");
    expect(line).toMatch(/42/);
  });

  it("formats the gap in statement currency, not portfolio base", () => {
    const line = buildAccountStatementGapLine(
      row({
        id: "usd-gap",
        currency: "USD",
        integrityStatus: "gap",
        integrityDelta: 12.5,
        periodStart: "2026-07-01",
        periodEnd: "2026-07-31",
      }),
      "en-US",
      (_period, delta) => delta,
    );
    expect(line).toMatch(/\$|USD|US\$/);
    expect(line).not.toMatch(/€/);
  });
});

describe("selectStatementForPeriod", () => {
  it("prefers overlapping period over older", () => {
    const selected = selectStatementForPeriod(
      [
        row({
          id: "old",
          periodStart: "2026-01-01",
          periodEnd: "2026-01-31",
          createdAt: "2026-02-01T00:00:00.000Z",
        }),
        row({
          id: "mar",
          periodStart: "2026-03-01",
          periodEnd: "2026-03-31",
          createdAt: "2026-04-01T00:00:00.000Z",
          integrityStatus: "gap",
          integrityDelta: 5,
        }),
      ],
      2026,
      3,
    );
    expect(selected?.id).toBe("mar");
  });

  it("returns most recent when none overlap", () => {
    const selected = selectStatementForPeriod(
      [
        row({
          id: "a",
          createdAt: "2026-01-01T00:00:00.000Z",
        }),
        row({
          id: "b",
          createdAt: "2026-06-01T00:00:00.000Z",
        }),
      ],
      2025,
      1,
    );
    expect(selected?.id).toBe("b");
  });
});

describe("latestStatementByAccountId", () => {
  it("keeps newest per account", () => {
    const map = latestStatementByAccountId([
      row({
        id: "1",
        accountId: "acc-a",
        createdAt: "2026-01-01T00:00:00.000Z",
      }),
      row({
        id: "2",
        accountId: "acc-a",
        createdAt: "2026-02-01T00:00:00.000Z",
      }),
      row({
        id: "3",
        accountId: "acc-b",
        createdAt: "2026-01-15T00:00:00.000Z",
      }),
    ]);
    expect(map.get("acc-a")?.id).toBe("2");
    expect(map.get("acc-b")?.id).toBe("3");
  });
});
