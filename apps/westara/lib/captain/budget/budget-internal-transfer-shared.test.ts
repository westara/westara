import { describe, expect, it } from "vitest";

import { composeBankBookingPayee } from "@/lib/captain/budget/bank-booking-identity-shared";
import { BUDGET_ACCOUNT_TRANSFER_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";
import {
  bookingLooksLikeInternalTransfer,
  bookingMatchesListedAccount,
  findUniqueInternalTransferPairs,
  internalTransferCategoryForBooking,
  isInternalTransferLeftoverCategory,
  isSilentInternalTransferRewriteCategory,
  settlementClusterNeedle,
} from "@/lib/captain/budget/budget-internal-transfer-shared";

describe("bookingLooksLikeInternalTransfer", () => {
  it("treats Giro Wertpapierabrechnung as an internal move", () => {
    expect(
      bookingLooksLikeInternalTransfer(
        "Musterbank eG WERTPAPIERABRECHNUNG KAUF WKN 870747",
      ),
    ).toBe(true);
    expect(
      bookingLooksLikeInternalTransfer("Effektenabrechnung Verkauf Microsoft"),
    ).toBe(true);
    expect(bookingLooksLikeInternalTransfer("Umbuchung auf Tagesgeld")).toBe(
      true,
    );
    expect(bookingLooksLikeInternalTransfer("Kartenabrechnung Visa")).toBe(
      true,
    );
  });

  it("does not steal grocers, fees, or salary", () => {
    expect(bookingLooksLikeInternalTransfer("REWE SAGT DANKE")).toBe(false);
    expect(bookingLooksLikeInternalTransfer("Abschluss Kontoführung")).toBe(
      false,
    );
    expect(bookingLooksLikeInternalTransfer("Gehalt Sparkasse")).toBe(false);
  });
});

describe("bookingMatchesListedAccount", () => {
  const accounts = [
    { id: "giro", name: "Kontokorrent", accountType: "bank_cash" },
    { id: "ing", name: "ING Extra-Konto", accountType: "bank_cash" },
    { id: "depot", name: "VR Depot", accountType: "bank_portfolio" },
  ];

  it("matches a distinctive listed cash name and skips the host tape", () => {
    expect(
      bookingMatchesListedAccount("SEPA an ING Extra-Konto", accounts, {
        hostAccountId: "giro",
      }),
    ).toBe(true);
    expect(
      bookingMatchesListedAccount(
        "Musterbank eG WERTPAPIERABRECHNUNG",
        accounts,
        { hostAccountId: "giro" },
      ),
    ).toBe(false);
  });

  it("matches a listed IBAN in remittance", () => {
    expect(
      bookingMatchesListedAccount("Umbuchung DE89 3704 0044 0532 0130 00", [
        {
          id: "save",
          name: "Sparkonto",
          accountType: "bank_cash",
          iban: "DE89370400440532013000",
        },
      ]),
    ).toBe(true);
  });
});

describe("isSilentInternalTransferRewriteCategory", () => {
  it("leaves Savings for the captain to confirm", () => {
    expect(isSilentInternalTransferRewriteCategory("Savings")).toBe(false);
    expect(isSilentInternalTransferRewriteCategory("Groceries")).toBe(true);
    expect(
      isSilentInternalTransferRewriteCategory(BUDGET_ACCOUNT_TRANSFER_CATEGORY),
    ).toBe(false);
  });
});

describe("isInternalTransferLeftoverCategory", () => {
  it("treats AIS and heuristic catch-alls as leftover", () => {
    expect(isInternalTransferLeftoverCategory("Miscellaneous", "expense")).toBe(
      true,
    );
    expect(isInternalTransferLeftoverCategory("Other", "expense")).toBe(true);
    expect(isInternalTransferLeftoverCategory("Other", "income")).toBe(true);
    expect(isInternalTransferLeftoverCategory("Other Income", "income")).toBe(
      true,
    );
    expect(isInternalTransferLeftoverCategory("Groceries", "expense")).toBe(
      false,
    );
  });
});

describe("internalTransferCategoryForBooking", () => {
  it("does not file an ATM slip as a transfer because the bank name matches", () => {
    expect(
      internalTransferCategoryForBooking({
        text: "MUSTERBANK EG Musterstadt CRS/Musterstadt/DE 11.09.2026/12:00 girocard GA 37040044/00",
        flow: "expense",
        listedAccounts: [
          {
            id: "save",
            name: "Musterbank",
            accountType: "bank_cash",
          },
        ],
        hostAccountId: "giro",
      }),
    ).toBeNull();
  });

  it("returns Account transfer for securities settlement", () => {
    expect(
      internalTransferCategoryForBooking({
        text: composeBankBookingPayee(
          "Musterbank eG",
          "WERTPAPIERABRECHNUNG KAUF WKN A2QPMG",
        ),
        flow: "expense",
      }),
    ).toBe(BUDGET_ACCOUNT_TRANSFER_CATEGORY);
  });
});

describe("settlementClusterNeedle", () => {
  it("clusters on wertpapierabrechnung not the bank name", () => {
    expect(
      settlementClusterNeedle("Musterbank eG\nWERTPAPIERABRECHNUNG KAUF"),
    ).toBe("wertpapierabrechnung");
  });
});

describe("findUniqueInternalTransferPairs", () => {
  it("pairs unique opposite-flow listed-account legs", () => {
    const pairs = findUniqueInternalTransferPairs(
      [
        {
          id: "out",
          date: "2026-09-01",
          amount: 500,
          flow: "expense",
          accountId: "giro",
          category: "Account transfer",
          payee: "ING Extra-Konto",
        },
        {
          id: "in",
          date: "2026-09-01",
          amount: 500,
          flow: "income",
          accountId: "ing",
          category: "Account transfer",
          payee: "Kontokorrent",
        },
      ],
      [
        { id: "giro", name: "Kontokorrent", accountType: "bank_cash" },
        { id: "ing", name: "ING Extra-Konto", accountType: "bank_cash" },
      ],
    );
    expect(pairs).toHaveLength(1);
    expect(pairs[0]?.from.id).toBe("out");
    expect(pairs[0]?.to.id).toBe("in");
  });

  it("stays silent when the amount match is ambiguous", () => {
    expect(
      findUniqueInternalTransferPairs([
        {
          id: "out",
          date: "2026-09-01",
          amount: 500,
          flow: "expense",
          accountId: "giro",
          category: "Account transfer",
          payee: "Umbuchung",
        },
        {
          id: "in-a",
          date: "2026-09-01",
          amount: 500,
          flow: "income",
          accountId: "ing",
          category: "Account transfer",
          payee: "Umbuchung",
        },
        {
          id: "in-b",
          date: "2026-09-01",
          amount: 500,
          flow: "income",
          accountId: "save",
          category: "Account transfer",
          payee: "Umbuchung",
        },
      ]),
    ).toEqual([]);
  });

  it("does not pair groceries with coincidental income", () => {
    expect(
      findUniqueInternalTransferPairs([
        {
          id: "out",
          date: "2026-09-01",
          amount: 42.5,
          flow: "expense",
          accountId: "giro",
          category: "Groceries",
          payee: "REWE SAGT DANKE",
        },
        {
          id: "in",
          date: "2026-09-01",
          amount: 42.5,
          flow: "income",
          accountId: "pay",
          category: "Salary — Full-time",
          payee: "Gehalt",
        },
      ]),
    ).toEqual([]);
  });
});
