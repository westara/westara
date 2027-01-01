import { describe, expect, it } from "vitest";

import type { AccountStatementRow } from "@/lib/captain/budget/budget-statement-shared";
import {
  accountStatementClosingMeta,
  buildAccountStatementGapLine,
  formatAccountStatementPeriodLabel,
  isStatementGapSupersededByCashSnapshot,
  latestStatementByAccountId,
  recheckStatementGap,
  selectStatementGapsForPeriod,
} from "@/lib/captain/budget/budget-statement-shared";

/** Period and delta only: what most of these tests look at. */
const copy = {
  more: (delta: string, date: string) => `more ${delta} on ${date}`,
  less: (delta: string, date: string) => `less ${delta} on ${date}`,
  file: (period: string, delta: string) => `${period}: ${delta}`,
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
        copy,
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
      copy,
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
      copy,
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
      copy,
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
      buildAccountStatementGapLine(gapRow, "de-DE", copy, {
        asOfDate: "2026-12-23",
        updatedAt: "2026-12-23T10:05:00.000Z",
      }),
    ).toBeNull();

    // Not superseded when cash snapshot is for an older date
    expect(
      buildAccountStatementGapLine(gapRow, "de-DE", copy, {
        asOfDate: "2026-11-30",
        updatedAt: "2026-12-23T10:05:00.000Z",
      }),
    ).toContain("12,34");

    // Not superseded when a fresh gapped statement is imported after an older balance write
    expect(
      buildAccountStatementGapLine(gapRow, "de-DE", copy, {
        asOfDate: "2026-12-23",
        updatedAt: "2026-12-23T09:55:00.000Z",
      }),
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
        buildAccountStatementGapLine(gapRow, "de-DE", copy, cashOpening),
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
        buildAccountStatementGapLine(badCreated, "de-DE", copy, cashOpening),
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
      buildAccountStatementGapLine(gapRow, "de-DE", copy, restored),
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

/** Opening 1000.00, rows −106.67, closing 893.33: the file adds up. */
const BALANCE_GAP = {
  id: "gap",
  accountId: "acc-a",
  periodStart: "2026-12-01",
  periodEnd: "2026-12-08",
  openingBalance: 1000,
  signedTxSum: -106.67,
  closingBalance: 893.33,
  integrityStatus: "gap" as const,
  integrityDelta: -4.17,
  createdAt: "2026-12-08T10:00:00.000Z",
};
const EARLIER_OPENING = {
  asOfDate: "2026-12-07",
  updatedAt: "2026-12-07T10:00:00.000Z",
};

describe("recheckStatementGap", () => {
  const live = (
    balance: number | null,
    cashOpening: {
      asOfDate: string;
      updatedAt: string;
    } | null = EARLIER_OPENING,
    manualCash = true,
  ) => ({ manualCash, balance, cashOpening });

  it("says how far the balance is off today, not at the import", () => {
    expect(recheckStatementGap(row(BALANCE_GAP), live(900))).toMatchObject({
      integrityStatus: "gap",
      gapKind: "balance",
      integrityDelta: -6.67,
    });
  });

  it("closes once the account shows the bank's balance", () => {
    expect(recheckStatementGap(row(BALANCE_GAP), live(893.33))).toMatchObject({
      integrityStatus: "balanced",
      integrityDelta: 0,
    });
  });

  it("closes when the balance was confirmed after the import", () => {
    expect(
      recheckStatementGap(
        row(BALANCE_GAP),
        live(890, {
          asOfDate: "2026-12-08",
          updatedAt: "2026-12-08T10:05:00.000Z",
        }),
      ).integrityStatus,
    ).toBe("balanced");
  });

  it.each([
    [
      "the shown balance starts later",
      live(5, {
        asOfDate: "2026-12-09",
        updatedAt: "2026-12-01T00:00:00.000Z",
      }),
    ],
    ["the bank owns the balance now", live(900, EARLIER_OPENING, false)],
    ["the account has no balance", live(null, null)],
  ])("closes when %s", (_label, state) => {
    expect(recheckStatementGap(row(BALANCE_GAP), state).integrityStatus).toBe(
      "balanced",
    );
  });

  it("keeps a file that does not add up, whatever the balance says", () => {
    const file = row({ ...BALANCE_GAP, signedTxSum: -100, integrityDelta: 1 });
    expect(recheckStatementGap(file, live(893.33))).toMatchObject({
      integrityStatus: "gap",
      gapKind: "file",
      integrityDelta: -6.67,
    });
  });

  it.each(["USD", " usd "])(
    "never reads a %j closing against the EUR balance",
    (currency) => {
      const usd = row({ ...BALANCE_GAP, currency, gapKind: "balance" });
      const checked = recheckStatementGap(usd, live(900));
      expect(checked).toMatchObject({
        integrityStatus: "unknown",
        integrityDelta: -4.17,
      });
      expect(checked.gapKind).toBeUndefined();
      expect(buildAccountStatementGapLine(checked, "en-US", copy)).toBeNull();
      expect(selectStatementGapsForPeriod([checked], 2026, 12)).toEqual([]);
    },
  );

  it("keeps a USD file that does not add up, in its own currency", () => {
    const file = row({
      ...BALANCE_GAP,
      currency: "USD",
      signedTxSum: -100,
      integrityDelta: 1,
    });
    expect(recheckStatementGap(file, live(893.33))).toMatchObject({
      integrityStatus: "gap",
      gapKind: "file",
      integrityDelta: -6.67,
    });
  });

  it.each(["eur", " EUR ", ""])("reads a %j closing as EUR", (currency) => {
    expect(
      recheckStatementGap(row({ ...BALANCE_GAP, currency }), live(900)),
    ).toMatchObject({ gapKind: "balance", integrityDelta: -6.67 });
  });

  it("leaves a statement without a gap alone", () => {
    const ok = row({ ...BALANCE_GAP, integrityStatus: "balanced" });
    expect(recheckStatementGap(ok, live(1))).toBe(ok);
  });
});

describe("gap line for another currency", () => {
  const usd = (partial: Partial<AccountStatementRow>) =>
    row({ ...BALANCE_GAP, id: "usd", currency: "USD", ...partial });

  it.each([
    ["a balance gap", { gapKind: "balance" as const }],
    ["an unchecked gap whose file adds up", { gapKind: undefined }],
  ])("shows no line for %s", (_label, partial) => {
    expect(
      buildAccountStatementGapLine(usd(partial), "en-US", copy),
    ).toBeNull();
  });

  it("still shows a file that does not add up, in USD", () => {
    const line = buildAccountStatementGapLine(
      usd({ gapKind: "file", signedTxSum: -100, integrityDelta: -6.67 }),
      "en-US",
      copy,
    );
    expect(line).toMatch(/\$|USD/);
    expect(line).toContain("6.67");
    expect(line).not.toMatch(/^(more|less) /);
  });

  it("leaves EUR balance lines as they were", () => {
    expect(
      buildAccountStatementGapLine(
        row({ ...BALANCE_GAP, id: "eur", gapKind: "balance" }),
        "en-US",
        copy,
      ),
    ).toMatch(/^more /);
  });
});

describe("gap wording", () => {
  it("tells more from less, and a balance from a file", () => {
    const line = (partial: Partial<AccountStatementRow>) =>
      buildAccountStatementGapLine(
        row({ ...BALANCE_GAP, gapKind: "balance", ...partial }),
        "en-US",
        copy,
      );
    expect(line({})).toMatch(/^more .*4\.17 on 8\sDecember/);
    expect(line({ integrityDelta: 4.17 })).toMatch(/^less .*4\.17/);
    expect(line({ gapKind: "file" })).toMatch(/^Dec 2026: /);
  });
});

describe("selectStatementGapsForPeriod", () => {
  const rows = [
    row(BALANCE_GAP),
    row({ ...BALANCE_GAP, id: "b", accountId: "acc-b" }),
    // A newer statement of the same account that is fine.
    row({
      ...BALANCE_GAP,
      id: "b2",
      accountId: "acc-b",
      integrityStatus: "balanced",
      createdAt: "2026-12-09T10:00:00.000Z",
    }),
    row({ ...BALANCE_GAP, id: "c", accountId: "acc-c" }),
  ];

  it("lists every account whose newest statement has a gap", () => {
    expect(
      selectStatementGapsForPeriod(rows, 2026, 12).map((r) => r.id),
    ).toEqual(["gap", "c"]);
    expect(selectStatementGapsForPeriod(rows, 2026, null)).toHaveLength(2);
  });

  it("shows nothing from another month", () => {
    expect(selectStatementGapsForPeriod(rows, 2026, 11)).toEqual([]);
    expect(selectStatementGapsForPeriod(rows, 2025, null)).toEqual([]);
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
