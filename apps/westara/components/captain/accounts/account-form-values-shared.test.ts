import { describe, expect, it } from "vitest";

import {
  accountFormWritePayload,
  accountIbanPayload,
  emptyAccountForm,
} from "@/components/captain/accounts/account-form-values-shared";

/**
 * Bug: an account that stores only ibanLast4 (new-write rows; `iban` column
 * null) opens the edit form with an empty IBAN field. Saving anything sent
 * `iban: null`, and PATCH maps that to parseIbanForStorage(null), which clears
 * ibanLast4. An edit must only touch the IBAN when the user changed the field.
 */
describe("accountIbanPayload", () => {
  const editLast4Only = {
    mode: "edit" as const,
    accountType: "bank_cash" as const,
    iban: "",
    initialIban: "",
    initialAccountType: "bank_cash" as const,
  };

  it("edit of a last4-only account without touching the IBAN omits iban", () => {
    expect(accountIbanPayload(editLast4Only)).toEqual({});
  });

  it("edit with a newly entered IBAN sends it", () => {
    expect(
      accountIbanPayload({
        ...editLast4Only,
        iban: " DE89 3704 0044 0532 0130 00 ",
      }),
    ).toEqual({ iban: "DE89 3704 0044 0532 0130 00" });
  });

  it("explicit clear: user empties a field that had a value -> null", () => {
    expect(
      accountIbanPayload({
        ...editLast4Only,
        initialIban: "DE89370400440532013000",
        iban: "  ",
      }),
    ).toEqual({ iban: null });
  });

  it("edit with an unchanged legacy IBAN omits iban", () => {
    expect(
      accountIbanPayload({
        ...editLast4Only,
        initialIban: "DE89370400440532013000",
        iban: "DE89370400440532013000",
      }),
    ).toEqual({});
  });

  it("edit that changes a cash account to a non-bank type clears the IBAN", () => {
    expect(
      accountIbanPayload({ ...editLast4Only, accountType: "bank_portfolio" }),
    ).toEqual({ iban: null });
  });

  it("edit of a non-bank account that stays non-bank omits iban", () => {
    expect(
      accountIbanPayload({
        ...editLast4Only,
        accountType: "bank_portfolio",
        initialAccountType: "bank_portfolio",
      }),
    ).toEqual({});
  });

  it("create keeps the old behaviour (value or null)", () => {
    expect(accountIbanPayload({ ...editLast4Only, mode: "create" })).toEqual({
      iban: null,
    });
    expect(
      accountIbanPayload({
        ...editLast4Only,
        mode: "create",
        iban: "DE89370400440532013000",
      }),
    ).toEqual({ iban: "DE89370400440532013000" });
  });
});

describe("accountFormWritePayload — Darlehensbetrag", () => {
  function payload(accountType: "loan" | "other", originalPrincipal: string) {
    const values = {
      ...emptyAccountForm("EUR", accountType),
      name: "Baufinanzierung",
      remainingPrincipal: "152.000,00",
      remainingPrincipalAsOf: "2026-12-01",
      originalPrincipal,
    };
    return accountFormWritePayload({
      mode: "edit",
      name: values.name,
      values,
      baseCode: "EUR",
      isIlliquid: false,
      isLoanOther: true,
      initialIban: "",
      initialAccountType: accountType,
      walletChain: null,
    }) as Record<string, unknown>;
  }

  it("sends the typed loan amount on a loan", () => {
    expect(payload("loan", "400.000,00").originalPrincipal).toBe(400000);
  });

  it("blank clears it", () => {
    expect(payload("loan", "").originalPrincipal).toBeNull();
  });

  it("an unreadable or zero draft leaves the stored amount alone", () => {
    expect("originalPrincipal" in payload("loan", "0")).toBe(false);
    expect("originalPrincipal" in payload("loan", "abc")).toBe(false);
  });

  it("never sends it for a leftover other row (loan-only CHECK)", () => {
    expect("originalPrincipal" in payload("other", "400000")).toBe(false);
  });
});
