import { describe, expect, it } from "vitest";

import {
  accountFormWritePayload,
  accountIbanPayload,
  accountToFormValues,
  emptyAccountForm,
  illiquidMetaFromForm,
} from "@/components/captain/accounts/account-form-values-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";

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

  it("edit with only the last four digits sends them (server keeps last4 only)", () => {
    expect(accountIbanPayload({ ...editLast4Only, iban: " 8862 " })).toEqual({
      iban: "8862",
    });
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

describe("illiquidMetaFromForm — values below 1", () => {
  it.each(["0,125", "0.125"])("keeps %s as a decimal", (typed) => {
    const land = {
      ...emptyAccountForm("EUR", "home"),
      siteKind: "land" as const,
      landArea: typed,
      landAreaUnit: "ha" as const,
    };
    expect(illiquidMetaFromForm(land)?.landAreaM2).toBe(1250);

    const coin = { ...emptyAccountForm("EUR", "valuable"), weightGrams: typed };
    expect(illiquidMetaFromForm(coin)?.weightGrams).toBe(0.125);
  });

  it.each([
    ["999", 999],
    ["0,999", 999],
    ["0.585", 585],
    ["1.000", 1000],
    ["999,9", undefined],
    ["0", undefined],
  ])("reads fineness %s as %s parts per thousand", (typed, fineness) => {
    const coin = { ...emptyAccountForm("EUR", "valuable"), fineness: typed };
    expect(illiquidMetaFromForm(coin)?.fineness).toBe(fineness);
  });
});

describe("weight in grams", () => {
  const weigh = (typed: string) =>
    illiquidMetaFromForm({
      ...emptyAccountForm("EUR", "valuable"),
      weightGrams: typed,
    })?.weightGrams;

  it.each([
    ["31,103", 31.103],
    ["31,1035", 31.1035],
    ["0,125", 0.125],
    ["1,000", 1],
    ["12,5", 12.5],
    ["1.000", 1000],
    ["1.250", 1250],
    ["1.250,5", 1250.5],
    ["1000", 1000],
  ])("reads %s as %s", (typed, grams) => {
    expect(weigh(typed)).toBe(grams);
  });

  it.each([31.103, 3.214, 31.1035, 0.125, 1250, 12.5])(
    "opens a stored weight of %s so that saving keeps it",
    (stored) => {
      const values = accountToFormValues(
        {
          name: "Krügerrand",
          accountType: "valuable",
          illiquidMeta: { metal: "gold", weightGrams: stored },
        } as AccountSettingsRow,
        "EUR",
      );
      expect(values.weightGrams).toBe(String(stored).replace(".", ","));
      expect(illiquidMetaFromForm(values)?.weightGrams).toBe(stored);
    },
  );
});

describe("accountFormWritePayload: savings switch", () => {
  function flag(
    mode: "create" | "edit",
    patch: Partial<ReturnType<typeof emptyAccountForm>>,
    accountType: "bank_cash" | "bank_portfolio" = "bank_cash",
  ) {
    const values = {
      ...emptyAccountForm("EUR", accountType),
      name: "Commerzbank",
      ...patch,
    };
    const payload = accountFormWritePayload({
      mode,
      name: values.name,
      values,
      baseCode: "EUR",
      isIlliquid: false,
      isLoanOther: false,
      initialIban: "",
      initialAccountType: accountType,
      walletChain: null,
    }) as Record<string, unknown>;
    return payload.savingsAccount;
  }

  it("saves a new cash account as savings", () => {
    expect(flag("create", {})).toBe(true);
  });

  it("saves a new current account as not savings", () => {
    expect(flag("create", { name: "Girokonto" })).toBe(false);
    expect(flag("create", { name: "ING Giro" })).toBe(false);
  });

  it("keeps an explicit tick on a current account", () => {
    expect(flag("create", { name: "Girokonto", savingsAccount: true })).toBe(
      true,
    );
  });

  it("keeps an explicit untick", () => {
    expect(flag("create", { savingsAccount: false })).toBe(false);
  });

  it("leaves Portemonnaie, depots and existing accounts alone", () => {
    expect(flag("create", { asPortemonnaie: true })).toBeUndefined();
    expect(flag("create", {}, "bank_portfolio")).toBeUndefined();
    expect(flag("edit", {})).toBeUndefined();
  });
});
