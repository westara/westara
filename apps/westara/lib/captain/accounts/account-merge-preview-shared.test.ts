import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  accountMergeChoicesReady,
  accountMergeErrorCopyKey,
  accountMergeHiddenDropIds,
  accountMergeUiCandidate,
  buildAccountMergePreview,
} from "@/lib/captain/accounts/account-merge-preview-shared";
import {
  type AccountMergeAccount,
  type AccountMergeBooking,
  planAccountMerge,
} from "@/lib/captain/accounts/account-merge-shared";

function account(
  id: string,
  patch: Partial<AccountMergeAccount> = {},
): AccountMergeAccount {
  return {
    id,
    userId: "user-1",
    name: id,
    accountType: "bank_cash",
    nativeCurrency: "EUR",
    createdAt: "2024-01-01T00:00:00.000Z",
    productKind: "kontokorrent",
    ...patch,
  };
}

function booking(
  id: string,
  patch: Partial<AccountMergeBooking> &
    Pick<AccountMergeBooking, "accountId" | "date" | "amountCents">,
): AccountMergeBooking {
  return { id, payee: "REWE", category: "Groceries", ...patch };
}

function readApp(rel: string): string {
  return readFileSync(path.join(import.meta.dirname, rel), "utf8");
}

describe("account merge preview", () => {
  it("lists only drop-side unclear bookings and keeps counts", () => {
    const keep = account("keep", { name: "Giro", hasLiveLink: false });
    const drop = account("drop", {
      name: "Giro neu",
      createdAt: "2025-06-01T00:00:00.000Z",
      hasLiveLink: true,
    });
    const rows = [
      booking("k1", {
        accountId: "keep",
        date: "2026-08-10",
        amountCents: -350,
        payee: "Bäcker",
      }),
      booking("k2", {
        accountId: "keep",
        date: "2026-08-10",
        amountCents: -350,
        payee: "Bäcker",
      }),
      booking("d1", {
        accountId: "drop",
        date: "2026-08-10",
        amountCents: -350,
        payee: "Bäcker",
        notes: "secret note",
      }),
      booking("d2", {
        accountId: "drop",
        date: "2026-08-10",
        amountCents: -350,
        payee: "Bäcker",
      }),
      booking("move", {
        accountId: "drop",
        date: "2026-09-01",
        amountCents: -100,
        payee: "ALDI",
      }),
    ];
    const plan = planAccountMerge(keep, drop, rows, {
      statements: [
        {
          id: "st",
          accountId: "drop",
          periodEnd: "2026-09-02",
          closingCents: 31671,
        },
      ],
      contracts: [{ id: "c1", paymentAccountId: "drop" }],
    });
    const preview = buildAccountMergePreview(plan, keep, drop, rows);
    expect(preview?.ambiguous.map((row) => row.id).sort()).toEqual([
      "d1",
      "d2",
    ]);
    expect(preview?.ambiguous.every((row) => !("notes" in row))).toBe(true);
    expect(preview?.moveCount).toBe(1);
    expect(preview?.pairCount).toBe(0);
    expect(preview?.contractCount).toBe(1);
    expect(preview?.keepBookingCount).toBe(2);
    expect(preview?.dropBookingCount).toBe(3);
    expect(preview?.balanceCents).toBe(31671);
    expect(JSON.stringify(preview)).not.toMatch(/secret note/);
  });

  it("hides an open drop and leaves other inactive accounts alone", () => {
    const now = Date.parse("2026-10-11T00:00:00.000Z");
    const hidden = accountMergeHiddenDropIds(
      [
        {
          dropAccountId: "drop",
          restoreUntil: "2026-11-10T00:00:00.000Z",
        },
        {
          dropAccountId: "restored",
          restoreUntil: "2026-11-10T00:00:00.000Z",
          restoredAt: "2026-10-12T00:00:00.000Z",
        },
        {
          dropAccountId: "expired",
          restoreUntil: "2026-10-01T00:00:00.000Z",
        },
      ],
      now,
    );
    expect(hidden).toEqual(["drop"]);
  });

  it("offers only the same currency and a compatible kind", () => {
    const giro = {
      id: "giro",
      accountType: "bank_cash",
      nativeCurrency: "EUR",
      productKind: "kontokorrent",
    };
    expect(
      accountMergeUiCandidate(giro, {
        ...giro,
        id: "other",
        isActive: true,
      }),
    ).toBe(true);
    expect(
      accountMergeUiCandidate(giro, {
        ...giro,
        id: "chf",
        nativeCurrency: "CHF",
        isActive: true,
      }),
    ).toBe(false);
    expect(
      accountMergeUiCandidate(giro, {
        id: "loan",
        accountType: "loan",
        nativeCurrency: "EUR",
        isActive: true,
      }),
    ).toBe(false);
    expect(
      accountMergeUiCandidate(giro, { ...giro, id: "giro", isActive: true }),
    ).toBe(false);
    expect(
      accountMergeUiCandidate(giro, {
        ...giro,
        id: "off",
        isActive: false,
      }),
    ).toBe(false);
  });

  it("requires an explicit choice for every unclear drop row", () => {
    expect(accountMergeChoicesReady(["d1"], {})).toBe(false);
    expect(accountMergeChoicesReady(["d1"], { d1: "keep_both" })).toBe(true);
    expect(accountMergeChoicesReady([], {})).toBe(true);
    expect(accountMergeErrorCopyKey("ACCOUNT_MERGE_CURRENCY")).toBe(
      "refusedCurrency",
    );
    expect(accountMergeErrorCopyKey("ACCOUNT_MERGE_OWNER")).toBe(
      "refusedOwner",
    );
    expect(accountMergeErrorCopyKey("ACCOUNT_MERGE_AMBIGUOUS")).toBe(
      "needChoice",
    );
  });

  it("does not post the old one-click merge from the bank section", () => {
    const status = readApp(
      "../../../components/captain/bank-ais/bank-ais-status.tsx",
    );
    const dialogs = readApp(
      "../../../components/captain/bank-ais/bank-ais-status-dialogs.tsx",
    );
    const route = readApp("../../../app/api/accounts/merge/route.ts");
    expect(status).not.toContain("/api/bank-ais/merge");
    expect(status).toContain("onRequestMerge");
    expect(dialogs).not.toContain("onConfirmMerge");
    expect(route).toContain("getApiUserId");
    expect(route).toContain("applyAccountMerge");
  });

  it("offers only pairs the server would merge", () => {
    const base = {
      accountType: "bank_cash",
      nativeCurrency: "EUR",
      isActive: true,
    };
    const linked = (
      id: string,
      ibanLast4: string | null,
      iban: string | null = null,
    ) => ({
      ...base,
      id,
      iban,
      ibanLast4,
      hasBankLink: true,
    });
    const manual = (id: string, ibanLast4: string | null) => ({
      ...base,
      id,
      iban: null,
      ibanLast4,
      hasBankLink: false,
    });
    expect(
      accountMergeUiCandidate(linked("a", "3000"), linked("b", "3000")),
    ).toBe(true);
    expect(accountMergeUiCandidate(linked("a", null), linked("b", null))).toBe(
      false,
    );
    expect(
      accountMergeUiCandidate(linked("a", "3000"), linked("b", "2051")),
    ).toBe(false);
    expect(
      accountMergeUiCandidate(linked("a", "3000"), manual("m", null)),
    ).toBe(true);
    expect(
      accountMergeUiCandidate(linked("a", "3000"), manual("m", "2051")),
    ).toBe(false);
    expect(
      accountMergeUiCandidate(manual("m", null), {
        ...manual("ibkr", null),
        liveBookSources: {
          ais: false,
          etoro: false,
          wealthapi: false,
          ibkr: true,
        },
      }),
    ).toBe(false);
    expect(
      accountMergeUiCandidate(
        linked("a", null, "DE89370400440532013000"),
        linked("b", null, "DE89 3704 0044 0532 0130 00"),
      ),
    ).toBe(true);
  });

  describe("uiIbanLast4 guard (via accountMergeUiCandidate)", () => {
    const row = (
      id: string,
      iban: string | null,
      ibanLast4: string | null = null,
    ) => ({
      id,
      accountType: "bank_cash",
      nativeCurrency: "EUR",
      isActive: true,
      iban,
      ibanLast4,
      hasBankLink: true,
    });
    const sealed = "enc:book:v1:AAAAAAAAAAAAAAAAAAAAAAAAAAAA1234";

    it("never derives a tail from a sealed enc: value", () => {
      expect(accountMergeUiCandidate(row("a", sealed), row("b", sealed))).toBe(
        false,
      );
      expect(
        accountMergeUiCandidate(row("a", sealed), row("b", null, "1234")),
      ).toBe(false);
    });

    it("derives the last four of a valid plaintext IBAN (shape only)", () => {
      const iban = "DE00000000000000000071";
      expect(
        accountMergeUiCandidate(row("a", iban), row("b", null, "0071")),
      ).toBe(true);
      expect(
        accountMergeUiCandidate(row("a", iban), row("b", null, "0072")),
      ).toBe(false);
    });

    it("prefers the stored ibanLast4", () => {
      expect(
        accountMergeUiCandidate(row("a", null, "0071"), row("b", null, "0071")),
      ).toBe(true);
      expect(
        accountMergeUiCandidate(
          row("a", sealed, "0071"),
          row("b", null, "0071"),
        ),
      ).toBe(true);
    });

    it("yields null for null, empty, and malformed values", () => {
      for (const bad of [
        null,
        "",
        "   ",
        "NOTANIBAN12345",
        "DE12",
        "12345678901234567890",
      ]) {
        expect(accountMergeUiCandidate(row("a", bad), row("b", bad))).toBe(
          false,
        );
      }
    });
  });
});
