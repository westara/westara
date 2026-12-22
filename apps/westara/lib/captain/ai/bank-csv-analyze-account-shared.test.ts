/**
 * P0: import account sent with /api/analyze-csv. Synthetic fixtures only
 * (L-33): placeholder IBANs, fake ids and names.
 */
import { describe, expect, it } from "vitest";

import { resolveBankCsvAnalyzeAccountId } from "@/lib/captain/ai/bank-csv-analyze-account-shared";

const giro = {
  id: "acct-mara-giro",
  name: "Qzxv Giro",
  accountType: "bank_cash",
  isActive: true,
  iban: "DE89370400440532013000",
};
const joint = {
  id: "acct-joint",
  name: "Qzxv Joint",
  accountType: "bank_cash",
  isActive: true,
  iban: "DE74123456780000000042",
};
const depot = {
  id: "acct-depot",
  name: "Qzxv Depot",
  accountType: "brokerage",
  isActive: true,
  iban: "DE74123456780000000099",
};

const summary = (iban: string | null, accountName: string | null = null) => ({
  iban,
  accountName,
  multiStatement: false,
});

describe("resolveBankCsvAnalyzeAccountId", () => {
  it("IBAN match → that account", () => {
    expect(
      resolveBankCsvAnalyzeAccountId({
        accounts: [giro, joint],
        summary: summary("DE74123456780000000042"),
      }),
    ).toBe("acct-joint");
  });

  it("unknown IBAN (new account from file) → null", () => {
    expect(
      resolveBankCsvAnalyzeAccountId({
        accounts: [giro, joint],
        summary: summary("DE11500105170000000077"),
      }),
    ).toBeNull();
  });

  it("no accounts → null", () => {
    expect(
      resolveBankCsvAnalyzeAccountId({
        accounts: [],
        summary: summary(null),
      }),
    ).toBeNull();
  });

  it("non-cash account is never sent", () => {
    expect(
      resolveBankCsvAnalyzeAccountId({
        accounts: [depot],
        rememberedId: "acct-depot",
        summary: summary(null),
      }),
    ).toBeNull();
  });

  it("no IBAN in the file → remembered account is not sent (S2-B)", () => {
    // The picker may still preselect it; it is no evidence of whose file it is.
    expect(
      resolveBankCsvAnalyzeAccountId({
        accounts: [giro, joint],
        rememberedId: "acct-mara-giro",
        summary: summary(null),
      }),
    ).toBeNull();
  });

  it("no IBAN, single cash account (sole default) → not sent", () => {
    expect(
      resolveBankCsvAnalyzeAccountId({
        accounts: [giro],
        summary: summary(null),
      }),
    ).toBeNull();
  });

  it("no IBAN but the file's account name matches → sent", () => {
    expect(
      resolveBankCsvAnalyzeAccountId({
        accounts: [giro, joint],
        rememberedId: "acct-mara-giro",
        summary: summary(null, "Qzxv Joint"),
      }),
    ).toBe("acct-joint");
  });

  it("last-4 match → sent", () => {
    expect(
      resolveBankCsvAnalyzeAccountId({
        accounts: [giro, { ...joint, iban: null, ibanLast4: "0042" }],
        summary: summary("DE74123456780000000042"),
      }),
    ).toBe("acct-joint");
  });
});
