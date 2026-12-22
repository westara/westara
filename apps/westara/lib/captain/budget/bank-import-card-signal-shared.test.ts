import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { isValidIbanFormat } from "@/lib/captain/accounts/account-iban-shared";
import { parseCamt } from "@/lib/captain/ai/bank-camt-parsers-shared";
import {
  bankImportIbanProductKind,
  bankImportProductKindsConflict,
} from "@/lib/captain/budget/bank-import-card-signal-shared";
import {
  bankImportAccountProductKind,
  bankImportStatementProductKind,
} from "@/lib/captain/budget/budget-import-label-shared";

// Synthetic cooperative-bank IBANs (fake BLZ 99960000, banking-group digit 6):
// valid checksum, synthetic account numbers sharing the tail 5790;
// 900-prefix = card account, 0-prefix = current account.
const VR_CARD = "DE21999600009000135790";
const VR_GIRO = "DE38999600000000135790";
const OTHER_BANK_9 = "DE70100200309000135790";

function fixture(name: string): string {
  return readFileSync(join(__dirname, "../import/fixtures", name), "utf8");
}

describe("bankImportIbanProductKind (S2-8 card signal)", () => {
  it("synthetic IBANs are valid and share the last-4", () => {
    for (const iban of [VR_CARD, VR_GIRO, OTHER_BANK_9]) {
      expect(isValidIbanFormat(iban)).toBe(true);
    }
    expect(VR_CARD.slice(-4)).toBe(VR_GIRO.slice(-4));
  });

  it("reads card from the 900-prefix and giro from the 0-prefix at a cooperative bank", () => {
    expect(bankImportIbanProductKind(VR_CARD)).toBe("card");
    expect(bankImportIbanProductKind(VR_GIRO)).toBe("giro");
    expect(bankImportIbanProductKind("de71 9996 0000 9000 4524 68")).toBe(
      "card",
    );
  });

  it("is unknown for other bank groups, other prefixes, bad checksums, tails, and blanks", () => {
    expect(bankImportIbanProductKind(OTHER_BANK_9)).toBeNull();
    // Cooperative bank, but not the card or Giro shape.
    expect(bankImportIbanProductKind("DE65999600009100135790")).toBeNull();
    expect(bankImportIbanProductKind("DE07999600005000135790")).toBeNull();
    // Not German.
    expect(bankImportIbanProductKind("GB82WEST12345698765432")).toBeNull();
    expect(bankImportIbanProductKind("DE72999600009000135790")).toBeNull();
    expect(bankImportIbanProductKind("5790")).toBeNull();
    expect(bankImportIbanProductKind(null)).toBeNull();
    expect(bankImportIbanProductKind("")).toBeNull();
  });

  it("conflict needs two known, different kinds", () => {
    expect(bankImportProductKindsConflict("card", "giro")).toBe(true);
    expect(bankImportProductKindsConflict("giro", "card")).toBe(true);
    expect(bankImportProductKindsConflict("card", "card")).toBe(false);
    expect(bankImportProductKindsConflict("card", null)).toBe(false);
    expect(bankImportProductKindsConflict(undefined, "giro")).toBe(false);
  });
});

describe("statement and account kinds", () => {
  it("statement: a product name wins; the file IBAN fills a holder name", () => {
    expect(
      bankImportStatementProductKind({
        fileIban: VR_CARD,
        fileAccountName: "SYNTH Holder",
      }),
    ).toBe("card");
    expect(
      bankImportStatementProductKind({
        fileIban: VR_GIRO,
        fileAccountName: "SYNTH Holder",
      }),
    ).toBe("giro");
    expect(
      bankImportStatementProductKind({
        fileIban: OTHER_BANK_9,
        fileAccountName: "SYNTH Holder",
      }),
    ).toBeNull();
    expect(
      bankImportStatementProductKind({
        fileIban: OTHER_BANK_9,
        fileAccountName: "Kreditkartenkonto",
      }),
    ).toBe("card");
  });

  it("account: credit_card type, then the name, then a stored full IBAN", () => {
    expect(
      bankImportAccountProductKind({
        accountType: "credit_card",
        name: "SYNTH Holder",
      }),
    ).toBe("card");
    expect(
      bankImportAccountProductKind({
        accountType: "bank_cash",
        name: "SYNTH Holder",
        iban: VR_CARD,
      }),
    ).toBe("card");
    expect(
      bankImportAccountProductKind({
        accountType: "bank_cash",
        name: "Girokonto",
      }),
    ).toBe("giro");
    expect(
      bankImportAccountProductKind({
        accountType: "bank_cash",
        name: "SYNTH Holder",
      }),
    ).toBeNull();
    // A sealed (ciphertext) IBAN is not an IBAN: falls back to the name.
    expect(
      bankImportAccountProductKind({
        accountType: "bank_cash",
        name: "Kreditkartenkonto",
        iban: "enc:v1:synthetic",
      }),
    ).toBe("card");
  });
});

describe("IBAN fills only an unknown name kind (#400 S2-1)", () => {
  // Synthetic IBANs, fake BLZ only: 99960000 (group 6), 99990000 (group 9),
  // 99950000 (Sparkasse, group 5). PADDED_* is a zero-padded short account
  // number, which the weak `0…` leg reads as Giro.
  const PADDED_GROUP_6 = "DE24999600000001234567";
  const GROUP_9_CARD = "DE93999900009000135790";
  const PADDED_GROUP_9 = "DE13999900000000135790";
  const PADDED_SPARKASSE_5 = "DE14999500000000135790";
  const SPARKASSE_5_CARD_SHAPE = "DE94999500009000135790";

  it("the synthetic IBANs are valid", () => {
    for (const iban of [
      PADDED_GROUP_6,
      GROUP_9_CARD,
      PADDED_GROUP_9,
      PADDED_SPARKASSE_5,
      SPARKASSE_5_CARD_SHAPE,
    ]) {
      expect(isValidIbanFormat(iban)).toBe(true);
    }
  });

  it("group 9 BLZ: 900-prefix is card, 0-prefix is giro, like group 6", () => {
    expect(bankImportIbanProductKind(GROUP_9_CARD)).toBe("card");
    expect(bankImportIbanProductKind(PADDED_GROUP_9)).toBe("giro");
  });

  it("Sparkasse (group 5) has no IBAN card signal: unknown", () => {
    expect(bankImportIbanProductKind(PADDED_SPARKASSE_5)).toBeNull();
    expect(bankImportIbanProductKind(SPARKASSE_5_CARD_SHAPE)).toBeNull();
  });

  it("statement: a card-named file stays card with a zero-padded group-6/9 IBAN", () => {
    for (const fileIban of [PADDED_GROUP_6, PADDED_GROUP_9]) {
      expect(bankImportIbanProductKind(fileIban)).toBe("giro");
      expect(
        bankImportStatementProductKind({
          fileIban,
          fileAccountName: "SYNTH Kreditkarte",
        }),
      ).toBe("card");
    }
    // Holder name only: the IBAN still fills it in (S2-8 / S2-12).
    expect(
      bankImportStatementProductKind({
        fileIban: PADDED_GROUP_6,
        fileAccountName: "SYNTH Holder",
      }),
    ).toBe("giro");
    // Sparkasse: no IBAN signal, the name decides.
    expect(
      bankImportStatementProductKind({
        fileIban: PADDED_SPARKASSE_5,
        fileAccountName: "SYNTH Holder",
      }),
    ).toBeNull();
  });

  it("account: a card-named account stays card with a zero-padded stored IBAN", () => {
    expect(
      bankImportAccountProductKind({
        accountType: "bank_cash",
        name: "SYNTH Kreditkartenkonto",
        iban: PADDED_GROUP_6,
      }),
    ).toBe("card");
    // Holder name: the stored IBAN fills it in.
    expect(
      bankImportAccountProductKind({
        accountType: "bank_cash",
        name: "SYNTH Holder",
        iban: VR_GIRO,
      }),
    ).toBe("giro");
    // Account type still wins over a Giro name.
    expect(
      bankImportAccountProductKind({
        accountType: "credit_card",
        name: "Girokonto",
        iban: PADDED_GROUP_9,
      }),
    ).toBe("card");
  });
});

describe("synthetic VR CAMT.052 card and Giro files", () => {
  it("the parser surfaces the statement IBAN and holder name; the IBAN tells card from Giro", () => {
    const card = parseCamt(fixture("camt052-vr-card-synthetic.xml"));
    const giro = parseCamt(fixture("camt052-vr-giro-synthetic.xml"));
    expect(card.errors).toEqual([]);
    expect(giro.errors).toEqual([]);
    expect(card.format).toBe("camt052");
    expect(card.statement?.iban).toBe(VR_CARD);
    expect(giro.statement?.iban).toBe(VR_GIRO);
    // Holder name only: no product name to go by.
    expect(card.statement?.accountName).toBe("SYNTH Holder");
    expect(giro.statement?.accountName).toBe("SYNTH Holder");
    expect(card.transactions).toHaveLength(4);
    expect(giro.transactions).toHaveLength(3);
    expect(
      bankImportStatementProductKind({
        fileIban: card.statement?.iban,
        fileAccountName: card.statement?.accountName,
      }),
    ).toBe("card");
    expect(
      bankImportStatementProductKind({
        fileIban: giro.statement?.iban,
        fileAccountName: giro.statement?.accountName,
      }),
    ).toBe("giro");
  });
});
