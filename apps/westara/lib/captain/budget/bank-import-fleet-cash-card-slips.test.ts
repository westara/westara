/**
 * Holder-only VR card CAMTs: the file names only the holder, but every line
 * carries a card slip ("… VISA … Umsatz vom dd.mm.yyyy"). Such a file counts
 * as a card statement for the Fleet cash toggle. Synthetic data only.
 */
import { describe, expect, it } from "vitest";

import {
  bankImportStatementLooksLikeCardSlips,
  resolveBankImportFleetCashEligibility,
} from "@/lib/captain/budget/bank-import-fleet-cash-shared";

const cardAccount = {
  id: "acct-card",
  name: "SYNTH Kreditkartenkonto",
  accountType: "bank_cash",
  nativeCurrency: "EUR",
};

const giroAccount = {
  id: "acct-giro",
  name: "SYNTH Girokonto",
  accountType: "bank_cash",
  nativeCurrency: "EUR",
};

const slip = (shop: string, day: string) => ({
  description: `${shop} VISA SYNTH CARD Umsatz vom ${day}.03.2030`,
});

/** VR-like card file: holder headline clamped, full text on slotMatchText. */
const cardFile = [
  slip("SYNTH SHOP", "02"),
  slip("SYNTH CAFE", "05"),
  {
    description: "MUSTER MAX",
    slotMatchText: "MUSTER MAX\nSYNTH TOOL EUR 12,34 Umsatz vom 07.03.2030",
  },
  slip("SYNTH BAKERY", "09"),
  slip("SYNTH FUEL", "11"),
];

const giroFile = [
  { description: "SYNTH ARBEITGEBER GEHALT" },
  { description: "SYNTH VERMIETER MIETE" },
  { description: "SYNTH STROM ABSCHLAG" },
  {
    description: "SYNTH KREDITKARTE ABRECHNUNG VISA Umsatz vom 28.02.2030",
  },
  { description: "SYNTH VERSICHERUNG" },
];

describe("bankImportStatementLooksLikeCardSlips", () => {
  it("a VR-like card file (every line a card slip) → true", () => {
    expect(bankImportStatementLooksLikeCardSlips(cardFile)).toBe(true);
  });

  it("a Giro file with one VISA settlement line → false", () => {
    expect(bankImportStatementLooksLikeCardSlips(giroFile)).toBe(false);
  });

  it("fewer than 3 rows → false, even when all are slips", () => {
    expect(bankImportStatementLooksLikeCardSlips(cardFile.slice(0, 2))).toBe(
      false,
    );
    expect(bankImportStatementLooksLikeCardSlips([])).toBe(false);
  });

  it("needs at least 80 % slip lines", () => {
    // 4 of 5 = 80 % → true; 3 of 5 = 60 % → false.
    const fourOfFive = [...cardFile.slice(0, 4), { description: "SYNTH FEE" }];
    expect(bankImportStatementLooksLikeCardSlips(fourOfFive)).toBe(true);
    const threeOfFive = [
      ...cardFile.slice(0, 3),
      { description: "SYNTH FEE" },
      { description: "SYNTH ZINS" },
    ];
    expect(bankImportStatementLooksLikeCardSlips(threeOfFive)).toBe(false);
  });
});

const cardBase = {
  accountId: cardAccount.id,
  account: cardAccount,
  closing: -123.45,
  currency: "EUR",
  integrityStatus: "balanced" as const,
  periodEnd: "2030-03-31",
  fileAccountName: "MUSTER MAX",
  ledgerDatesKnown: true,
  storedOpeningAsOf: "2030-02-28",
  latestBookingDate: "2030-03-29",
};

describe("Fleet cash eligibility with card-slip files", () => {
  it("card account + card-slip file + closing → eligible with the card confirm, no explicit pick needed", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...cardBase,
      statementCardSlips: true,
    });
    expect(e.eligible).toBe(true);
    expect(e.reason).toBeNull();
    expect(e.requiresCardConfirm).toBe(true);
    expect(e.defaultOn).toBe(false);
  });

  it("card account + card-slip file without a closing → no_closing", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...cardBase,
      closing: null,
      statementCardSlips: true,
    });
    expect(e).toMatchObject({ eligible: false, reason: "no_closing" });
  });

  it("card-slip file on a Giro account → card_statement", () => {
    for (const accountExplicit of [false, true]) {
      const e = resolveBankImportFleetCashEligibility({
        ...cardBase,
        accountId: giroAccount.id,
        account: giroAccount,
        closing: 220.13,
        statementCardSlips: true,
        accountExplicit,
      });
      expect(e).toMatchObject({
        eligible: false,
        reason: "card_statement",
        requiresCardConfirm: false,
      });
    }
  });

  it("Giro / unknown file on the card account without an explicit pick → card_account", () => {
    for (const statementCardSlips of [false, undefined]) {
      const e = resolveBankImportFleetCashEligibility({
        ...cardBase,
        statementCardSlips,
      });
      expect(e).toMatchObject({ eligible: false, reason: "card_account" });
    }
  });

  it("explicit pick path unchanged (#388)", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...cardBase,
      accountExplicit: true,
      statementCardSlips: false,
    });
    expect(e.eligible).toBe(true);
    expect(e.requiresCardConfirm).toBe(true);
  });

  it("a positive closing on the card account stays card_account, slips or not", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...cardBase,
      closing: 220.13,
      statementCardSlips: true,
    });
    expect(e).toMatchObject({ eligible: false, reason: "card_account" });
  });

  it("Giro file on a Giro account stays eligible", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...cardBase,
      accountId: giroAccount.id,
      account: giroAccount,
      closing: 220.13,
      statementCardSlips: bankImportStatementLooksLikeCardSlips(giroFile),
    });
    expect(e.eligible).toBe(true);
    expect(e.requiresCardConfirm).toBe(false);
  });
});
