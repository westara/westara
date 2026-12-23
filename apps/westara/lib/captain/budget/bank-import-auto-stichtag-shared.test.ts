import { describe, expect, it } from "vitest";

import {
  bankImportFleetCashSwitchIntentionallyOff,
  bankImportShouldRememberFleetCashPref,
  decideBankImportAutoStichtag,
  formatBankImportStatementAmount,
} from "@/lib/captain/budget/bank-import-auto-stichtag-shared";
import { resolveBankImportFleetCashEligibility } from "@/lib/captain/budget/bank-import-fleet-cash-shared";

// Synthetic values only.
const giro = {
  id: "acct-synth",
  name: "SYNTH Giro",
  accountType: "bank_cash",
  nativeCurrency: "EUR",
};

function decide(
  overrides: Partial<
    Parameters<typeof resolveBankImportFleetCashEligibility>[0]
  > = {},
  fileStatus: "balanced" | "gap" | "unknown" = "balanced",
  extra: { switchIntentionallyOff?: boolean; printedByBank?: boolean } = {},
) {
  const input = {
    accountId: giro.id,
    account: giro,
    closing: 1234.56,
    currency: "EUR",
    integrityStatus: fileStatus,
    periodEnd: "2030-03-31",
    lastTxDate: "2030-03-30",
    ledgerDatesKnown: true,
    storedOpeningAsOf: "2030-02-28",
    latestBookingDate: "2030-02-20",
    fileAccountName: "SYNTH Girokonto",
    ...overrides,
  };
  return decideBankImportAutoStichtag({
    eligibility: resolveBankImportFleetCashEligibility(input),
    fileStatus,
    periodEnd: input.periodEnd,
    storedOpeningAsOf: input.storedOpeningAsOf,
    statementCardSlips: input.statementCardSlips,
    ...extra,
  });
}

describe("decideBankImportAutoStichtag", () => {
  it("takes a balance the bank printed without an opening to check", () => {
    expect(decide({}, "unknown")).toEqual({
      advance: false,
      reason: "not_balanced",
    });
    expect(decide({}, "unknown", { printedByBank: true })).toEqual({
      advance: true,
      closing: 1234.56,
      asOfDate: "2030-03-31",
    });
  });

  it("keeps every other guard for a printed balance", () => {
    const printed = { printedByBank: true };
    expect(
      decide({ storedOpeningAsOf: "2030-03-31" }, "unknown", printed),
    ).toEqual({ advance: false, reason: "not_newer" });
    expect(
      decide({}, "unknown", { ...printed, switchIntentionallyOff: true }),
    ).toEqual({ advance: false, reason: "switch_off" });
    expect(
      decide({ statementCardSlips: true }, "unknown", printed),
    ).toMatchObject({ advance: false });
  });

  it("advances to the closing as of period end when newer than the Stichtag", () => {
    expect(decide()).toEqual({
      advance: true,
      closing: 1234.56,
      asOfDate: "2030-03-31",
    });
  });

  it("creates the first Stichtag when none exists", () => {
    expect(decide({ storedOpeningAsOf: null })).toMatchObject({
      advance: true,
      asOfDate: "2030-03-31",
    });
  });

  it("never moves the Stichtag back for a backfill file", () => {
    // Older than the Stichtag: stale, never offered.
    expect(
      decide({
        periodEnd: "2030-01-31",
        lastTxDate: "2030-01-30",
        latestBookingDate: "2030-01-01",
      }),
    ).toEqual({ advance: false, reason: "not_eligible" });
    // Same day as the Stichtag: not newer, no write.
    expect(
      decide({ periodEnd: "2030-02-28", lastTxDate: "2030-02-27" }),
    ).toEqual({ advance: false, reason: "not_newer" });
  });

  it("skips card accounts and card statements", () => {
    const card = { ...giro, name: "SYNTH Kreditkarte" };
    // Card account, card's own statement: never automatic.
    expect(
      decide({
        account: card,
        fileAccountName: "SYNTH Kreditkarte",
        accountExplicit: true,
      }).advance,
    ).toBe(false);
    // Even when the eligibility allows a card stamp (explicit confirm path).
    const eligible = resolveBankImportFleetCashEligibility({
      accountId: giro.id,
      account: giro,
      closing: 1,
      currency: "EUR",
      integrityStatus: "balanced",
      periodEnd: "2030-03-31",
      ledgerDatesKnown: true,
    });
    expect(
      decideBankImportAutoStichtag({
        eligibility: { ...eligible, requiresCardConfirm: true },
        fileStatus: "balanced",
        periodEnd: "2030-03-31",
        storedOpeningAsOf: null,
      }),
    ).toEqual({ advance: false, reason: "card_account" });
    // Card statement on a Giro: refused upstream.
    expect(decide({ fileAccountName: "SYNTH Kreditkarte" })).toEqual({
      advance: false,
      reason: "not_eligible",
    });
  });

  it("does not advance when the file check is not balanced", () => {
    expect(decide({}, "gap")).toEqual({
      advance: false,
      reason: "not_balanced",
    });
    expect(decide({}, "unknown")).toEqual({
      advance: false,
      reason: "not_balanced",
    });
  });

  it("needs a real period end (no fallback to the last booking date)", () => {
    expect(decide({ periodEnd: null })).toEqual({
      advance: false,
      reason: "no_period_end",
    });
  });

  it("does not advance a non-EUR or non-cash account", () => {
    expect(decide({ currency: "USD" }).advance).toBe(false);
    expect(
      decide({ account: { ...giro, accountType: "broker" } }).advance,
    ).toBe(false);
  });

  it("S3-7: a Giro-named file with card slips is eligible for the manual switch but never advances the Stichtag", () => {
    // #400 S3-9 Side A stays for the manual path: the name decides the file
    // kind, so a Giro-named file on a Giro account is eligible.
    const eligibility = resolveBankImportFleetCashEligibility({
      accountId: giro.id,
      account: giro,
      closing: 1234.56,
      currency: "EUR",
      integrityStatus: "balanced",
      periodEnd: "2030-03-31",
      ledgerDatesKnown: true,
      storedOpeningAsOf: "2030-02-28",
      latestBookingDate: "2030-02-20",
      fileAccountName: "SYNTH Girokonto",
      statementCardSlips: true,
    });
    expect(eligibility.eligible).toBe(true);
    // Auto-Stichtag (Desk 08.12, S3-7): card slips in the file → no advance.
    expect(
      decide({ fileAccountName: "SYNTH Girokonto", statementCardSlips: true }),
    ).toEqual({ advance: false, reason: "card_slips" });
    // The same Giro-named file without slips advances.
    expect(decide({ fileAccountName: "SYNTH Girokonto" }).advance).toBe(true);
  });

  it("S2-2: a switch the user turned off blocks the advance; untouched is on", () => {
    expect(decide({}, "balanced", { switchIntentionallyOff: true })).toEqual({
      advance: false,
      reason: "switch_off",
    });
    expect(
      decide({}, "balanced", { switchIntentionallyOff: false }).advance,
    ).toBe(true);
    const off = bankImportFleetCashSwitchIntentionallyOff;
    // Turned off in this import.
    expect(off({ edited: true, draft: false, remembered: undefined })).toBe(
      true,
    );
    expect(off({ edited: true, draft: false, remembered: true })).toBe(true);
    // Turned on in this import, even if remembered off.
    expect(off({ edited: true, draft: true, remembered: false })).toBe(false);
    // Remembered off, not touched now.
    expect(off({ edited: false, draft: false, remembered: false })).toBe(true);
    // Default: no pref, not touched → on.
    expect(off({ edited: false, draft: false, remembered: undefined })).toBe(
      false,
    );
    expect(off({ edited: false, draft: false, remembered: null })).toBe(false);
    expect(off({ edited: false, draft: false, remembered: true })).toBe(false);
  });

  it("an untouched default is not remembered as off (the next import still advances)", () => {
    expect(
      bankImportShouldRememberFleetCashPref({ edited: false, switchOn: false }),
    ).toBe(false);
    expect(
      bankImportShouldRememberFleetCashPref({ edited: true, switchOn: false }),
    ).toBe(true);
    expect(
      bankImportShouldRememberFleetCashPref({ edited: false, switchOn: true }),
    ).toBe(true);
  });

  it("S2-3: balances and gaps show cents, a sub-euro gap is not 0 €", () => {
    const gap = formatBankImportStatementAmount(0.4, "de-DE");
    expect(gap).toContain("0,40");
    expect(gap).not.toMatch(/^0\s?€$/);
    expect(formatBankImportStatementAmount(1234.56, "de-DE")).toContain(
      "1.234,56",
    );
    expect(formatBankImportStatementAmount(1234.56, "en-US")).toContain(
      "1,234.56",
    );
  });

  it("zhRtb1Q: a CAMT closing shows cents in de and en, 2,00 is not 2 €", () => {
    const plain = (v: number, locale: string) =>
      formatBankImportStatementAmount(v, locale).replace(/\s/g, " ");
    expect(plain(1234.56, "de-DE")).toBe("1.234,56 €");
    expect(plain(1234.56, "de")).toBe("1.234,56 €");
    expect(plain(1234.56, "en")).toBe("€1,234.56");
    expect(plain(1234.56, "en-GB")).toBe("€1,234.56");
    expect(plain(2, "de-DE")).toBe("2,00 €");
    expect(plain(2, "en")).toBe("€2.00");
    expect(plain(2, "de-DE")).not.toBe("2 €");
  });
});
