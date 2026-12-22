import { describe, expect, it } from "vitest";
import { generateImportHash } from "@/lib/captain/ai/bank-csv-types-shared";
import {
  aisRowsToIntegrityTxs,
  extractAisOpeningClosing,
  extractRemoteBalances,
  normalizeBerlinGroupBookedTransaction,
  normalizeBerlinGroupBookedTransactions,
  normalizeRemoteAggregationTransaction,
} from "@/lib/captain/bank-ais/bank-ais-normalize-shared";
import { composeBankBookingPayee } from "@/lib/captain/budget/bank-booking-identity-shared";
import { computeStatementIntegrity } from "@/lib/captain/budget/budget-statement-integrity-shared";

describe("normalizeBerlinGroupBookedTransaction", () => {
  it("maps debit to expense with bankais hash", () => {
    const n = normalizeBerlinGroupBookedTransaction({
      transactionId: "tx-1",
      bookingDate: "2026-03-05",
      remittanceInformationUnstructured: "REWE Markt",
      transactionAmount: { amount: "-42.50", currency: "EUR" },
    });
    expect(n).toMatchObject({
      date: "2026-03-05",
      amount: 42.5,
      flow: "expense",
      currency: "EUR",
    });
    expect(n?.importHash).toBe("bankais:open_banking:tx-1");
    expect(n?.signedAmount).toBe(-42.5);
  });

  it("maps credit to income", () => {
    const n = normalizeBerlinGroupBookedTransaction({
      transactionId: "sal-1",
      bookingDate: "2026-03-01",
      debtorName: "ACME GmbH",
      transactionAmount: { amount: "4200.00", currency: "EUR" },
    });
    expect(n?.flow).toBe("income");
    expect(n?.amount).toBe(4200);
    expect(n?.description).toContain("ACME");
  });

  it("titles the counterpart and keeps remittance as memo", () => {
    const n = normalizeBerlinGroupBookedTransaction({
      transactionId: "tx-rewe",
      bookingDate: "2026-08-17",
      creditorName: "REWE Markt GmbH",
      remittanceInformationUnstructured: "REWE SAGT DANKE. Neustadt",
      transactionAmount: { amount: "-4.63", currency: "EUR" },
    });
    expect(n?.description.startsWith("REWE Markt GmbH")).toBe(true);
    expect(n?.description).toContain("REWE SAGT DANKE");
  });

  it("inverts a payment-rail counterpart", () => {
    const n = normalizeBerlinGroupBookedTransaction({
      transactionId: "tx-rail",
      bookingDate: "2026-08-17",
      creditorName: "SG-VR Payment GmbH",
      remittanceInformationUnstructured: "Bäcker Dries sagt Danke/WIESBADEN",
      transactionAmount: { amount: "-5.90", currency: "EUR" },
    });
    expect(n?.description.startsWith("Bäcker Dries")).toBe(true);
    expect(n?.description).toContain("WIESBADEN");
  });

  it("extracts the merchant when AIS has remittance but no creditor", () => {
    const n = normalizeBerlinGroupBookedTransaction({
      transactionId: "tx-pos",
      bookingDate: "2026-02-17",
      remittanceInformationUnstructured: "REWE SAGT DANKE. 40000001/Musterweg",
      additionalInformation: "Kartenzahlung",
      transactionAmount: { amount: "-12.34", currency: "EUR" },
    });
    expect(n?.description.startsWith("REWE SAGT DANKE")).toBe(true);
    expect(n?.description).toContain("Musterweg");
    expect(n?.description).not.toMatch(/Kartenzahlung/i);
    expect(n?.importHash).toBe("bankais:open_banking:tx-pos");
  });

  it("drops a mapped finAPI booking type from the stored payee", () => {
    const n = normalizeRemoteAggregationTransaction(
      {
        externalId: "tx-fin-pos",
        bookedOn: "2026-02-17",
        amount: "-12.34",
        currency: "EUR",
        description: "REWE SAGT DANKE. 40000001/Musterweg",
        purpose: "REWE SAGT DANKE. 40000001/Musterweg",
        bookingType: "Lastschrift",
      },
      "finapi",
    );
    expect(n?.description.startsWith("REWE SAGT DANKE")).toBe(true);
    expect(n?.description).not.toMatch(/Lastschrift/i);
    expect(n?.importHash).toBe("bankais:finapi:tx-fin-pos");
  });

  it("prefers bookingDate over valueDate", () => {
    const n = normalizeBerlinGroupBookedTransaction({
      transactionId: "d1",
      bookingDate: "2026-01-05",
      valueDate: "2026-01-06",
      transactionAmount: { amount: "-1.00", currency: "EUR" },
      remittanceInformationUnstructured: "x",
    });
    expect(n?.date).toBe("2026-01-05");
  });

  it("returns null without amount or date", () => {
    expect(
      normalizeBerlinGroupBookedTransaction({
        transactionAmount: { amount: "0", currency: "EUR" },
        bookingDate: "2026-01-01",
      }),
    ).toBeNull();
    expect(
      normalizeBerlinGroupBookedTransaction({
        transactionAmount: { amount: "10", currency: "EUR" },
      }),
    ).toBeNull();
  });

  it("falls back to content hash without transactionId", () => {
    const n = normalizeBerlinGroupBookedTransaction({
      bookingDate: "2026-02-01",
      remittanceInformationUnstructured: "Coffee",
      transactionAmount: { amount: "-3.50", currency: "EUR" },
    });
    expect(n?.importHash.startsWith("bankais:content:")).toBe(true);
  });

  it("C387-2: content hash stays on the pre-invert holder payee when there is no provider id", () => {
    const counterpart = "MUSTER MAX";
    const purpose =
      "SYNTHTOOL, SOFTWARE US SYNTHTOOL.COM EUR 17,23 1,00% AUSLANDSUMS. 0,17Umsatz vom 27.09.2023";
    const n = normalizeBerlinGroupBookedTransaction({
      bookingDate: "2023-09-29",
      creditorName: counterpart,
      remittanceInformationUnstructured: purpose,
      transactionAmount: { amount: "-17.40", currency: "EUR" },
    });
    const expectedPayee = composeBankBookingPayee(counterpart, purpose);
    expect(expectedPayee.startsWith("MUSTER MAX")).toBe(true);
    expect(n?.description).toBe(expectedPayee);
    expect(n?.importHash).toBe(
      generateImportHash({
        date: "2023-09-29",
        amount: 17.4,
        description: expectedPayee,
        flow: "expense",
      }).replace(/^bankcsv:/, "bankais:content:"),
    );
  });
});

describe("normalizeRemoteAggregationTransaction", () => {
  it("hashes with the live provider id", () => {
    const n = normalizeRemoteAggregationTransaction(
      {
        externalId: "tx-fin-1",
        bookedOn: "2026-03-05",
        amount: "-12.00",
        currency: "EUR",
        description: "REWE",
      },
      "finapi",
    );
    expect(n?.importHash).toBe("bankais:finapi:tx-fin-1");
    expect(n?.flow).toBe("expense");
  });

  it("resolves finAPI counterpart + purpose like CAMT", () => {
    const n = normalizeRemoteAggregationTransaction(
      {
        externalId: "tx-fin-2",
        bookedOn: "2026-08-17",
        amount: "-4.63",
        currency: "EUR",
        description: "REWE Markt GmbH",
        counterpartName: "REWE Markt GmbH",
        purpose: "REWE SAGT DANKE. Neustadt",
      },
      "finapi",
    );
    expect(n?.description.startsWith("REWE Markt GmbH")).toBe(true);
    expect(n?.description).toContain("REWE SAGT DANKE");
  });

  it("keeps an ATM booking label from a non-VR bank", () => {
    const n = normalizeRemoteAggregationTransaction(
      {
        externalId: "tx-atm-1",
        bookedOn: "2026-09-11",
        amount: "-100",
        currency: "EUR",
        description: "Sparkasse Hannover",
        counterpartName: "Sparkasse Hannover",
        purpose: "Karte 4921",
        bookingType: "Geldautomat",
      },
      "finapi",
    );
    expect(n?.description).toMatch(/Sparkasse Hannover/);
    expect(n?.description).toMatch(/Geldautomat/);
  });

  it("scopes the hash to the remote IBAN last4", () => {
    const n = normalizeRemoteAggregationTransaction(
      {
        externalId: "tx-fin-1",
        bookedOn: "2026-03-05",
        amount: "-12.00",
        currency: "EUR",
        description: "REWE",
      },
      "finapi",
      "0043",
    );
    expect(n?.importHash).toBe("bankais:finapi:0043:tx-fin-1");
  });

  it("C387-2: remote content hash stays on the pre-invert holder payee when there is no provider id", () => {
    const counterpart = "MUSTER MAX";
    const purpose =
      "SYNTHTOOL, SOFTWARE US SYNTHTOOL.COM EUR 17,23 1,00% AUSLANDSUMS. 0,17Umsatz vom 27.09.2023";
    const n = normalizeRemoteAggregationTransaction(
      {
        externalId: "",
        bookedOn: "2023-09-29",
        amount: "-17.40",
        currency: "EUR",
        description: counterpart,
        counterpartName: counterpart,
        purpose,
      },
      "finapi",
    );
    const expectedPayee = composeBankBookingPayee(counterpart, purpose);
    expect(n?.description).toBe(expectedPayee);
    expect(n?.importHash).toBe(
      generateImportHash({
        date: "2023-09-29",
        amount: 17.4,
        description: expectedPayee,
        flow: "expense",
      }).replace(/^bankcsv:/, "bankais:content:"),
    );
  });
});

describe("extractRemoteBalances", () => {
  it("takes the latest asOf as closing", () => {
    expect(
      extractRemoteBalances([
        {
          externalId: "a",
          amount: "100",
          currency: "EUR",
          asOf: "2026-01-01",
        },
        {
          externalId: "b",
          amount: "140",
          currency: "EUR",
          asOf: "2026-01-10",
        },
      ]),
    ).toEqual({ opening: null, closing: 140, currency: "EUR" });
  });
});

describe("AIS → statement integrity", () => {
  it("matches opening + signed sum = closing like CAMT path", () => {
    const rows = normalizeBerlinGroupBookedTransactions([
      {
        transactionId: "a",
        bookingDate: "2026-01-05",
        transactionAmount: { amount: "934.40", currency: "EUR" },
        remittanceInformationUnstructured: "in",
      },
      {
        transactionId: "b",
        bookingDate: "2026-01-05",
        transactionAmount: { amount: "-2.25", currency: "EUR" },
        remittanceInformationUnstructured: "out",
      },
      {
        transactionId: "c",
        bookingDate: "2026-01-06",
        transactionAmount: { amount: "-9.99", currency: "EUR" },
        remittanceInformationUnstructured: "out2",
      },
    ]);
    // 1000 + 934.40 - 12.24 = 1922.16
    const integrity = computeStatementIntegrity({
      opening: 1000,
      closing: 1922.16,
      transactions: aisRowsToIntegrityTxs(rows),
      currency: "EUR",
    });
    expect(integrity.status).toBe("balanced");
  });
});

describe("extractAisOpeningClosing", () => {
  it("prefers openingBooked and closingBooked", () => {
    const { opening, closing, currency } = extractAisOpeningClosing([
      {
        balanceType: "interimAvailable",
        balanceAmount: { amount: "50", currency: "EUR" },
      },
      {
        balanceType: "openingBooked",
        balanceAmount: { amount: "1000.00", currency: "EUR" },
      },
      {
        balanceType: "closingBooked",
        balanceAmount: { amount: "1100.00", currency: "EUR" },
      },
    ]);
    expect(opening).toBe(1000);
    expect(closing).toBe(1100);
    expect(currency).toBe("EUR");
  });
});
