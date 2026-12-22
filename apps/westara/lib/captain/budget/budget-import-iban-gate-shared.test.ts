import { describe, expect, it } from "vitest";
import { evaluateBankImportIbanGate } from "@/lib/captain/budget/budget-import-iban-gate-shared";
import type { BankImportAccountOption } from "@/lib/captain/budget/budget-import-label-shared";

const GIRO_IBAN = "DE89370400440532013000";
const OTHER_IBAN = "DE00500105175407324931";

function account(
  partial: Partial<BankImportAccountOption> &
    Pick<BankImportAccountOption, "id">,
): BankImportAccountOption {
  return {
    name: "Giro",
    accountType: "bank_cash",
    isActive: true,
    iban: null,
    ibanLast4: null,
    ...partial,
  };
}

describe("evaluateBankImportIbanGate", () => {
  it("allows a file with no IBAN", () => {
    expect(
      evaluateBankImportIbanGate({
        selected: account({ id: "a", iban: GIRO_IBAN }),
      }),
    ).toEqual({ ok: true, code: "ok" });
  });

  it("allows a unique IBAN match", () => {
    expect(
      evaluateBankImportIbanGate({
        fileIban: GIRO_IBAN,
        selected: account({ id: "a", iban: GIRO_IBAN }),
        accounts: [account({ id: "a", iban: GIRO_IBAN })],
      }),
    ).toEqual({ ok: true, code: "ok" });
  });

  it("refuses when the selected account has a different IBAN", () => {
    expect(
      evaluateBankImportIbanGate({
        fileIban: GIRO_IBAN,
        selected: account({ id: "b", iban: OTHER_IBAN }),
        accounts: [
          account({ id: "a", iban: GIRO_IBAN }),
          account({ id: "b", iban: OTHER_IBAN }),
        ],
      }),
    ).toEqual({ ok: false, code: "mismatch" });
  });

  it("refuses when last-4 tails differ", () => {
    expect(
      evaluateBankImportIbanGate({
        fileIban: "DE22123456789012340042",
        selected: account({ id: "card", ibanLast4: "6621" }),
      }),
    ).toEqual({ ok: false, code: "mismatch" });
  });

  it("refuses when another cash account already owns the file IBAN", () => {
    expect(
      evaluateBankImportIbanGate({
        fileIban: GIRO_IBAN,
        selected: account({ id: "b" }),
        accounts: [
          account({ id: "a", iban: GIRO_IBAN, name: "Right Giro" }),
          account({ id: "b", name: "Wrong Giro" }),
        ],
      }),
    ).toEqual({ ok: false, code: "mismatch" });
  });

  it("refuses mixed multi-statement files", () => {
    expect(
      evaluateBankImportIbanGate({
        fileIban: GIRO_IBAN,
        multiStatement: true,
        selected: account({ id: "a", iban: GIRO_IBAN }),
      }),
    ).toEqual({ ok: false, code: "mixed_statement" });
  });
});

it("refuses a card file on a giro that only shares the last-4", () => {
  expect(
    evaluateBankImportIbanGate({
      fileIban: "DE22123456789012340042",
      fileAccountName: "VR Bank Kreditkartenkonto",
      selected: account({
        id: "giro",
        name: "VR Bank Giro",
        ibanLast4: "0042",
      }),
    }),
  ).toEqual({ ok: false, code: "mismatch" });
});

it.each(["Girokonto", "Kontokorrent"])(
  "refuses a card file on a %s that only shares the last-4",
  (selectedName) => {
    expect(
      evaluateBankImportIbanGate({
        fileIban: "DE22123456789012340042",
        fileAccountName: "VR Bank Kreditkartenkonto",
        selected: account({
          id: "giro",
          name: selectedName,
          ibanLast4: "0042",
        }),
      }),
    ).toEqual({ ok: false, code: "mismatch" });
  },
);

it("refuses a Girokonto file on a Kreditkartenkonto that only shares the last-4", () => {
  expect(
    evaluateBankImportIbanGate({
      fileIban: "DE22123456789012340042",
      fileAccountName: "Girokonto",
      selected: account({
        id: "card",
        name: "Kreditkartenkonto",
        ibanLast4: "0042",
      }),
    }),
  ).toEqual({ ok: false, code: "mismatch" });
});

it("allows a holder-name card CAMT on a Kreditkartenkonto that only shares last-4", () => {
  expect(
    evaluateBankImportIbanGate({
      fileIban: GIRO_IBAN,
      fileAccountName: "Test Person",
      selected: account({
        id: "card",
        name: "Kreditkartenkonto",
        ibanLast4: "3000",
      }),
    }),
  ).toEqual({ ok: true, code: "ok" });
});

// Holder name and no IBAN card signal (non-VR bank): the kind stays unknown,
// so a holder-name file still passes on a card that shares the last-4. The
// owner check is the one mitigation when another account stores the IBAN.
it("a holder-name file from a bank without a card signal stays unknown (owner check still applies)", () => {
  expect(
    evaluateBankImportIbanGate({
      fileIban: "DE66123456789012346622",
      fileAccountName: "Test Person",
      selected: account({
        id: "card",
        name: "Kreditkartenkonto",
        ibanLast4: "6622",
      }),
    }),
  ).toEqual({ ok: true, code: "ok" });
  expect(
    evaluateBankImportIbanGate({
      fileIban: "DE66123456789012346622",
      fileAccountName: null,
      selected: account({
        id: "card",
        name: "Kreditkartenkonto",
        ibanLast4: "6622",
      }),
      accounts: [
        account({ id: "card", name: "Kreditkartenkonto", ibanLast4: "6622" }),
        account({ id: "giro", name: "SYNTH", iban: "DE66123456789012346622" }),
      ],
    }),
  ).toEqual({ ok: false, code: "mismatch" });
});

// S2-8 / S2-12: the VR IBAN is the card signal (900-prefix card, 0-prefix
// Giro, same tail). Both directions are one rule.
describe("CAMT card signal from the IBAN (S2-8 / S2-12)", () => {
  const VR_CARD = "DE21999600009000135790";
  const VR_GIRO = "DE38999600000000135790";

  it("refuses a holder-name Giro CAMT on a card account that only shares the last-4", () => {
    for (const selected of [
      account({ id: "card", name: "Kreditkartenkonto", ibanLast4: "5790" }),
      account({
        id: "card",
        name: "SYNTH Holder",
        accountType: "credit_card",
        ibanLast4: "5790",
      }),
    ]) {
      expect(
        evaluateBankImportIbanGate({
          fileIban: VR_GIRO,
          fileAccountName: "SYNTH Holder",
          selected,
        }),
      ).toEqual({ ok: false, code: "mismatch" });
    }
  });

  it("refuses a holder-name card CAMT on the Giro that only shares the last-4", () => {
    expect(
      evaluateBankImportIbanGate({
        fileIban: VR_CARD,
        fileAccountName: "SYNTH Holder",
        selected: account({ id: "giro", name: "Girokonto", ibanLast4: "5790" }),
      }),
    ).toEqual({ ok: false, code: "mismatch" });
  });

  it("allows each file on its own product sharing the last-4", () => {
    expect(
      evaluateBankImportIbanGate({
        fileIban: VR_CARD,
        fileAccountName: "SYNTH Holder",
        selected: account({
          id: "card",
          name: "Kreditkartenkonto",
          ibanLast4: "5790",
        }),
      }),
    ).toEqual({ ok: true, code: "ok" });
    expect(
      evaluateBankImportIbanGate({
        fileIban: VR_GIRO,
        fileAccountName: "SYNTH Holder",
        selected: account({ id: "giro", name: "Girokonto", ibanLast4: "5790" }),
      }),
    ).toEqual({ ok: true, code: "ok" });
  });

  it("an account with a holder name and no card type stays unknown (no new refusal)", () => {
    expect(
      evaluateBankImportIbanGate({
        fileIban: VR_CARD,
        fileAccountName: "SYNTH Holder",
        selected: account({
          id: "acct",
          name: "SYNTH Holder",
          ibanLast4: "5790",
        }),
      }),
    ).toEqual({ ok: true, code: "ok" });
  });
});

// #400 S2-1: a zero-padded short account number at a cooperative bank reads
// as Giro from the IBAN. It must not override a known card name, so a
// "Kreditkarte" file still lands on its own Kreditkartenkonto (shared last-4).
describe("zero-padded cooperative-bank IBAN vs product name (#400 S2-1)", () => {
  const PADDED_GROUP_6 = "DE24999600000001234567"; // tail 4567
  const PADDED_GROUP_9 = "DE13999900000000135790"; // tail 5790
  const GROUP_9_CARD = "DE93999900009000135790"; // tail 5790
  const PADDED_SPARKASSE_5 = "DE14999500000000135790"; // tail 5790

  it("accepts a padded group-6/9 card file on its own card account", () => {
    expect(
      evaluateBankImportIbanGate({
        fileIban: PADDED_GROUP_6,
        fileAccountName: "SYNTH Kreditkarte",
        selected: account({
          id: "card",
          name: "SYNTH Kreditkartenkonto",
          ibanLast4: "4567",
        }),
      }),
    ).toEqual({ ok: true, code: "ok" });
    expect(
      evaluateBankImportIbanGate({
        fileIban: PADDED_GROUP_9,
        fileAccountName: "SYNTH Kreditkarte",
        selected: account({
          id: "card",
          name: "SYNTH Holder",
          accountType: "credit_card",
          ibanLast4: "5790",
        }),
      }),
    ).toEqual({ ok: true, code: "ok" });
  });

  it("group 9 BLZ: a holder-name Giro file on a card account is still refused", () => {
    expect(
      evaluateBankImportIbanGate({
        fileIban: PADDED_GROUP_9,
        fileAccountName: "SYNTH Holder",
        selected: account({
          id: "card",
          name: "SYNTH Kreditkartenkonto",
          ibanLast4: "5790",
        }),
      }),
    ).toEqual({ ok: false, code: "mismatch" });
    expect(
      evaluateBankImportIbanGate({
        fileIban: GROUP_9_CARD,
        fileAccountName: "SYNTH Holder",
        selected: account({ id: "giro", name: "Girokonto", ibanLast4: "5790" }),
      }),
    ).toEqual({ ok: false, code: "mismatch" });
  });

  it("Sparkasse (group 5): no IBAN signal, a holder-name file stays unknown", () => {
    expect(
      evaluateBankImportIbanGate({
        fileIban: PADDED_SPARKASSE_5,
        fileAccountName: "SYNTH Holder",
        selected: account({
          id: "card",
          name: "SYNTH Kreditkartenkonto",
          ibanLast4: "5790",
        }),
      }),
    ).toEqual({ ok: true, code: "ok" });
  });
});

it("matches a last-4 file IBAN against a plain stored IBAN", () => {
  expect(
    evaluateBankImportIbanGate({
      fileIban: "3000",
      fileAccountName: "VR Bank Kreditkartenkonto",
      selected: account({ id: "giro", name: "Giro", iban: GIRO_IBAN }),
    }),
  ).toEqual({ ok: true, code: "ok" });
});

it("does not treat a missing file account name as a card mismatch", () => {
  expect(
    evaluateBankImportIbanGate({
      fileIban: GIRO_IBAN,
      selected: account({
        id: "card",
        name: "VR Bank Kreditkartenkonto",
        ibanLast4: "3000",
      }),
    }),
  ).toEqual({ ok: true, code: "ok" });
});

it("ignores leftover encrypted IBAN text and uses last-4", () => {
  expect(
    evaluateBankImportIbanGate({
      fileIban: GIRO_IBAN,
      selected: account({
        id: "a",
        iban: "enc:book:v1:not-an-iban",
        ibanLast4: "3000",
      }),
    }),
  ).toEqual({ ok: true, code: "ok" });
});
