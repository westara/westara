import { describe, expect, it } from "vitest";

import type { AccountStatementRow } from "@/lib/captain/budget/budget-statement-shared";
import {
  accountStatementClosingMeta,
  buildAccountStatementGapLine,
  buildAccountStatementTrustLine,
  formatAccountStatementPeriodLabel,
  isStatementGapSupersededByCashSnapshot,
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

  it("shows gap delta with cents", () => {
    const label = statementStatusLabel("gap", 42.35, copy, "en-US");
    expect(label.startsWith("Off by")).toBe(true);
    expect(label).toMatch(/42\.35/);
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

  it("formats the gap in statement currency with cents, not whole units", () => {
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
    expect(line).toContain("12.50");
    expect(line).not.toMatch(/€/);

    const deLine = buildAccountStatementGapLine(
      row({
        id: "eur-gap",
        currency: "EUR",
        integrityStatus: "gap",
        integrityDelta: 3.42,
        periodStart: "2026-12-01",
        periodEnd: "2026-12-23",
      }),
      "de-DE",
      (_period, delta) => delta,
    );
    expect(deLine).toContain("3,42");
  });

  it("hides a stale statement gap once a newer cash balance snapshot supersedes it", () => {
    const gapRow = row({
      id: "dec-gap",
      integrityStatus: "gap",
      integrityDelta: 12.34,
      periodStart: "2026-12-01",
      periodEnd: "2026-12-23",
      createdAt: "2026-12-23T10:00:00.000Z",
    });

    // Superseded: cash snapshot on/after periodEnd and written after statement import
    expect(
      isStatementGapSupersededByCashSnapshot(gapRow, {
        asOfDate: "2026-12-23",
        updatedAt: "2026-12-23T10:05:00.000Z",
      }),
    ).toBe(true);
    expect(
      buildAccountStatementGapLine(
        gapRow,
        "de-DE",
        (period, delta) => `${period}: ${delta}`,
        undefined,
        {
          asOfDate: "2026-12-23",
          updatedAt: "2026-12-23T10:05:00.000Z",
        },
      ),
    ).toBeNull();

    // Not superseded when cash snapshot is for an older date
    expect(
      buildAccountStatementGapLine(
        gapRow,
        "de-DE",
        (period, delta) => `${period}: ${delta}`,
        undefined,
        {
          asOfDate: "2026-11-30",
          updatedAt: "2026-12-23T10:05:00.000Z",
        },
      ),
    ).toContain("12,34");

    // Not superseded when a fresh gapped statement is imported after an older balance write
    expect(
      buildAccountStatementGapLine(
        gapRow,
        "de-DE",
        (period, delta) => `${period}: ${delta}`,
        undefined,
        {
          asOfDate: "2026-12-23",
          updatedAt: "2026-12-23T09:55:00.000Z",
        },
      ),
    ).toContain("12,34");
  });

  describe("fails closed when the cash save time is unknown (S3-1)", () => {
    const gapRow = row({
      id: "dec-gap",
      integrityStatus: "gap",
      integrityDelta: 12.34,
      periodStart: "2026-12-01",
      periodEnd: "2026-12-23",
      createdAt: "2026-12-23T10:00:00.000Z",
    });
    const fmt = (period: string, delta: string) => `${period}: ${delta}`;

    it.each([
      ["undefined", undefined],
      ["null", null],
      ["empty", ""],
      ["blank", "   "],
      ["unparseable", "not-a-date"],
    ])("keeps the gap when updatedAt is %s", (_label, updatedAt) => {
      const cashOpening = { asOfDate: "2026-12-23", updatedAt };
      expect(isStatementGapSupersededByCashSnapshot(gapRow, cashOpening)).toBe(
        false,
      );
      expect(
        buildAccountStatementGapLine(
          gapRow,
          "de-DE",
          fmt,
          undefined,
          cashOpening,
        ),
      ).toContain("12,34");
    });

    it("keeps the gap when the statement createdAt is unparseable", () => {
      const badCreated = { ...gapRow, createdAt: "2026-12-23-garbage" };
      const cashOpening = {
        asOfDate: "2026-12-23",
        updatedAt: "2026-12-23T10:05:00.000Z",
      };
      expect(
        isStatementGapSupersededByCashSnapshot(badCreated, cashOpening),
      ).toBe(false);
      expect(
        buildAccountStatementGapLine(
          badCreated,
          "de-DE",
          fmt,
          undefined,
          cashOpening,
        ),
      ).toContain("12,34");
    });
  });

  it("keeps the gap after Undo restores a snapshot written before the statement (S3-2)", () => {
    // Original cash save at 09:00 (dated 2026-12-31, on/after period end),
    // statement imported at 10:00, newer save at 10:05, then Undo at 10:10.
    const gapRow = row({
      id: "dec-gap",
      integrityStatus: "gap",
      integrityDelta: 12.34,
      periodStart: "2026-12-01",
      periodEnd: "2026-12-23",
      createdAt: "2026-12-23T10:00:00.000Z",
    });
    const originalCreatedAt = "2026-12-23T09:00:00.000Z";
    const undoNow = "2026-12-23T10:10:00.000Z";

    // Undo sets updated_at = created_at of the restored row.
    const restored = { asOfDate: "2026-12-31", updatedAt: originalCreatedAt };
    expect(isStatementGapSupersededByCashSnapshot(gapRow, restored)).toBe(
      false,
    );
    expect(
      buildAccountStatementGapLine(
        gapRow,
        "de-DE",
        (period, delta) => `${period}: ${delta}`,
        undefined,
        restored,
      ),
    ).toContain("12,34");

    // The old behaviour (updated_at = now) wrongly hid the gap.
    expect(
      isStatementGapSupersededByCashSnapshot(gapRow, {
        asOfDate: "2026-12-31",
        updatedAt: undoNow,
      }),
    ).toBe(true);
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
