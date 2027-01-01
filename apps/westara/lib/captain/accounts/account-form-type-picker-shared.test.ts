import { describe, expect, it } from "vitest";

import { withPortemonnaieTypeChoice } from "@/components/captain/accounts/account-form-type-list";
import {
  emptyAccountForm,
  illiquidMetaFromForm,
  initialAccountFormValues,
  withAccountFormType,
  withIlliquidFormPick,
  withPortemonnaieFormPick,
} from "@/components/captain/accounts/account-form-values-shared";
import {
  accountFormTypePickerExtraKey,
  accountFormTypePickerKey,
  accountTypeSelectLabel,
  eurPortemonnaieSlotTaken,
  ILLIQUID_FORM_PICKS,
  illiquidFormPickId,
  illiquidFormTypePickerKey,
  PORTEMONNAIE_FORM_PICK,
  portemonnaieTakenLine,
} from "@/lib/captain/accounts/account-form-type-picker-shared";
import {
  type AccountSettingsRow,
  accountTypeValuesForSelect,
} from "@/lib/captain/accounts/accounts-settings-shared";

describe("account form type picker", () => {
  it("names every manual create row, and leaves illiquid off the list", () => {
    const creatable = accountTypeValuesForSelect(null);
    expect(creatable.map((type) => accountFormTypePickerKey(type))).toEqual([
      "bankCash",
      "bankPortfolio",
      "btcWallet",
      "btcExchange",
      "loan",
      "membership",
    ]);
    expect(accountFormTypePickerKey("portemonnaie")).toBeNull();
    expect(accountFormTypePickerKey("home")).toBeNull();
    expect(accountFormTypePickerKey("other")).toBeNull();
    expect(accountFormTypePickerKey("misc")).toBeNull();
    expect(accountFormTypePickerKey("land")).toBeNull();
  });

  it("names the Sachwert rows, and maps property to home", () => {
    expect(ILLIQUID_FORM_PICKS).toEqual([
      "home",
      "land",
      "vehicle",
      "valuable",
      "misc",
    ]);
    expect(illiquidFormTypePickerKey("home")).toBe("home");
    expect(illiquidFormTypePickerKey("land")).toBe("land");
    expect(illiquidFormTypePickerKey("property")).toBe("home");
    expect(illiquidFormTypePickerKey("vehicle")).toBe("vehicle");
    expect(illiquidFormTypePickerKey("valuable")).toBe("valuable");
    expect(illiquidFormTypePickerKey("misc")).toBe("misc");
    expect(illiquidFormTypePickerKey("bank_cash")).toBeNull();
  });

  it("adds an extra line only on the wallet row", () => {
    expect(accountFormTypePickerExtraKey("bank_cash")).toBeNull();
    expect(accountFormTypePickerExtraKey("bank_portfolio")).toBeNull();
    expect(accountFormTypePickerExtraKey("btc_wallet")).toBe("btcWallet");
    expect(accountFormTypePickerExtraKey("btc_exchange")).toBeNull();
    expect(
      accountTypeSelectLabel({
        value: "btc_wallet",
        label: "BTC Wallet",
        network: "bitcoin",
        xbtWalletLabel: "Bitcoin XBT wallet",
      }),
    ).toBe("BTC Wallet");
    expect(
      accountTypeSelectLabel({
        value: "btc_wallet",
        label: "BTC Wallet",
        network: "xbt",
        xbtWalletLabel: "Bitcoin XBT wallet",
      }),
    ).toBe("Bitcoin XBT wallet");
    expect(
      accountTypeSelectLabel({
        value: "bank_cash",
        label: "Cash",
        network: "xbt",
        xbtWalletLabel: "Bitcoin XBT wallet",
      }),
    ).toBe("Cash");
    expect(accountFormTypePickerExtraKey("loan")).toBeNull();
    expect(accountFormTypePickerExtraKey("membership")).toBeNull();
  });

  it("puts Portemonnaie under Bargeld and clears the flag on another type", () => {
    const options = withPortemonnaieTypeChoice(
      [
        { value: "bank_cash", title: "Bargeld", line: "Giro" },
        { value: "bank_portfolio", title: "Depot", line: "Stocks" },
      ],
      { title: "Portemonnaie", line: "Cash in hand", disabled: false },
    );
    expect(options.map((row) => row.value)).toEqual([
      "bank_cash",
      PORTEMONNAIE_FORM_PICK,
      "bank_portfolio",
    ]);
    expect(options[1]?.cashOnHand).toBe(true);
    const picked = withPortemonnaieFormPick(emptyAccountForm("USD"), "USD");
    expect(picked.asPortemonnaie).toBe(true);
    expect(picked.accountType).toBe("bank_cash");
    expect(picked.nativeCurrency).toBe("EUR");
    expect(picked.name).toBe("");
    const cleared = withAccountFormType(picked, "bank_cash", "EUR");
    expect(cleared.asPortemonnaie).toBe(false);
    expect(
      eurPortemonnaieSlotTaken(
        [
          {
            isPortemonnaie: true,
            userId: "other",
            nativeCurrency: "EUR",
          },
        ],
        "me",
      ),
    ).toBe(false);
    expect(
      eurPortemonnaieSlotTaken(
        [{ isPortemonnaie: true, userId: "me", nativeCurrency: "EUR" }],
        "me",
      ),
    ).toBe(true);
    expect(portemonnaieTakenLine(true)).toBe("you");
    expect(portemonnaieTakenLine(false)).toBe("person");
  });

  it("keeps a valid fiat currency when the book stays fiat", () => {
    const prev = {
      ...emptyAccountForm("EUR"),
      nativeCurrency: "USD",
    };
    const next = withAccountFormType(prev, "bank_portfolio", "EUR");
    expect(next.accountType).toBe("bank_portfolio");
    expect(next.nativeCurrency).toBe("USD");
  });

  it("settles a bitcoin account in the portfolio base", () => {
    const prev = {
      ...emptyAccountForm("EUR"),
      nativeCurrency: "USD",
    };
    const next = withAccountFormType(prev, "btc_wallet", "EUR");
    expect(next.nativeCurrency).toBe("EUR");
  });

  it("defaults Sachwert include to false on the first pick and preserves user toggle thereafter", () => {
    const born = emptyAccountForm("EUR", "home");
    expect(born.includeInTotal).toBe(false);
    const picked = withAccountFormType(born, "valuable", "EUR", {
      firstIlliquidPick: true,
    });
    expect(picked.includeInTotal).toBe(false);
    const userOn = { ...picked, includeInTotal: true };
    const changed = withAccountFormType(userOn, "home", "EUR");
    expect(changed.includeInTotal).toBe(true);
    const hiddenHome = withAccountFormType(born, "valuable", "EUR");
    expect(hiddenHome.includeInTotal).toBe(false);
  });

  it("stamps a loan as-of when the date is empty", () => {
    const next = withAccountFormType(emptyAccountForm("EUR"), "loan", "EUR");
    expect(next.remainingPrincipalAsOf).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("defaults a new Sachwert value date to the day it is added", () => {
    const created = initialAccountFormValues({
      mode: "create",
      account: null,
      portfolioBase: "EUR",
      defaultAccountType: "valuable",
      defaultName: "  Goldmünze  ",
      today: "2026-10-14",
    });
    expect(created.valueAsOf).toBe("2026-10-14");
    expect(created.name).toBe("Goldmünze");
    const cash = initialAccountFormValues({
      mode: "create",
      account: null,
      portfolioBase: "EUR",
      defaultAccountType: "bank_cash",
      today: "2026-10-14",
    });
    expect(cash.valueAsOf).toBe("");
    const loan = initialAccountFormValues({
      mode: "create",
      account: null,
      portfolioBase: "EUR",
      defaultAccountType: "loan",
      today: "2026-10-14",
    });
    expect(loan.remainingPrincipalAsOf).toBe("2026-10-14");
    expect(loan.valueAsOf).toBe("");
  });

  it("keeps a stored Sachwert date when the amount is edited later", () => {
    const edited = initialAccountFormValues({
      mode: "edit",
      account: {
        name: "Goldmünze",
        accountType: "valuable",
        nativeCurrency: "EUR",
        yourValue: 1200,
        valueAsOf: "2019-03-01",
      } as AccountSettingsRow,
      portfolioBase: "EUR",
      today: "2026-10-14",
    });
    expect(edited.valueAsOf).toBe("2019-03-01");
    expect(edited.yourValue).toBe("1200");
    const changed = withAccountFormType(edited, "home", "EUR");
    expect(changed.valueAsOf).toBe("2019-03-01");
  });

  it("stores land as home and defaults include to false on first pick", () => {
    const born = emptyAccountForm("EUR", "home");
    const land = withIlliquidFormPick(born, "land", "EUR", { firstPick: true });
    expect(land.accountType).toBe("home");
    expect(land.siteKind).toBe("land");
    expect(land.includeInTotal).toBe(false);
    const house = withIlliquidFormPick(born, "home", "EUR", {
      firstPick: true,
    });
    expect(house.siteKind).toBe("");
    expect(house.includeInTotal).toBe(false);
    const kept = withIlliquidFormPick(house, "land", "EUR");
    expect(kept.includeInTotal).toBe(false);
    expect(kept.siteKind).toBe("land");
    const back = withIlliquidFormPick(
      { ...land, includeInTotal: true },
      "home",
      "EUR",
    );
    expect(back.includeInTotal).toBe(true);
    expect(back.siteKind).toBe("");
    expect(back.valueAsOf).toBe(land.valueAsOf);
  });

  it("saves land notes in square metres and reopens them as hectares", () => {
    const saved = illiquidMetaFromForm({
      ...emptyAccountForm("EUR", "home"),
      siteKind: "land",
      landUse: "arable",
      landArea: "2,4",
      landAreaUnit: "ha",
      livingSpaceM2: "80",
      yearBuilt: "1998",
    });
    expect(saved).toEqual({
      siteKind: "land",
      landUse: "arable",
      landAreaM2: 24_000,
    });
    const emptyNotes = illiquidMetaFromForm({
      ...emptyAccountForm("EUR", "home"),
      siteKind: "land",
    });
    expect(emptyNotes).toEqual({ siteKind: "land" });
    const edited = initialAccountFormValues({
      mode: "edit",
      account: {
        name: "Acker",
        accountType: "home",
        nativeCurrency: "EUR",
        yourValue: 80_000,
        valueAsOf: "2020-04-01",
        illiquidMeta: saved,
      } as AccountSettingsRow,
      portfolioBase: "EUR",
      today: "2026-10-14",
    });
    expect(edited.accountType).toBe("home");
    expect(edited.siteKind).toBe("land");
    expect(edited.landUse).toBe("arable");
    expect(edited.landArea).toBe("2.4");
    expect(edited.landAreaUnit).toBe("ha");
    expect(edited.valueAsOf).toBe("2020-04-01");
  });

  it("stores other as valuable and keeps an empty note on that row", () => {
    const born = emptyAccountForm("EUR", "home");
    const misc = withIlliquidFormPick(born, "misc", "EUR", { firstPick: true });
    expect(misc.accountType).toBe("valuable");
    expect(misc.itemKind).toBe("misc");
    expect(misc.includeInTotal).toBe(false);
    const metal = withIlliquidFormPick(born, "valuable", "EUR", {
      firstPick: true,
    });
    expect(metal.accountType).toBe("valuable");
    expect(metal.itemKind).toBe("");
    expect(metal.includeInTotal).toBe(false);
    const kept = withIlliquidFormPick(
      { ...metal, includeInTotal: true },
      "misc",
      "EUR",
    );
    expect(kept.includeInTotal).toBe(true);
    expect(kept.itemKind).toBe("misc");
    expect(kept.valueAsOf).toBe(metal.valueAsOf);
    const saved = illiquidMetaFromForm({
      ...misc,
      miscKind: "jewelry",
      metal: "gold",
      form: "physical_coin",
      weightGrams: "10",
    });
    expect(saved).toEqual({ itemKind: "misc", miscKind: "jewelry" });
    const emptyNotes = illiquidMetaFromForm(misc);
    expect(emptyNotes).toEqual({ itemKind: "misc" });
    const edited = initialAccountFormValues({
      mode: "edit",
      account: {
        name: "Kette",
        accountType: "valuable",
        nativeCurrency: "EUR",
        yourValue: 400,
        valueAsOf: "2021-01-02",
        illiquidMeta: saved,
      } as AccountSettingsRow,
      portfolioBase: "EUR",
      today: "2026-10-14",
    });
    expect(edited.itemKind).toBe("misc");
    expect(edited.miscKind).toBe("jewelry");
    expect(edited.valueAsOf).toBe("2021-01-02");
    expect(
      illiquidFormPickId({
        accountType: "valuable",
        itemKind: edited.itemKind,
      }),
    ).toBe("misc");
    expect(illiquidFormPickId({ accountType: "valuable" })).toBe("valuable");
  });

  it("asks for a chain on a new wallet and keeps a legacy wallet on Bitcoin", () => {
    const created = initialAccountFormValues({
      mode: "create",
      account: null,
      portfolioBase: "EUR",
      defaultAccountType: "btc_wallet",
      today: "2026-10-14",
    });
    expect(created.network).toBe("");
    const legacy = initialAccountFormValues({
      mode: "edit",
      account: {
        name: "Cold",
        accountType: "btc_wallet",
        network: null,
      } as AccountSettingsRow,
      portfolioBase: "EUR",
    });
    expect(legacy.network).toBe("bitcoin");
    const blake = initialAccountFormValues({
      mode: "edit",
      account: {
        name: "Blake",
        accountType: "btc_wallet",
        network: " xbt ",
      } as AccountSettingsRow,
      portfolioBase: "EUR",
    });
    expect(blake.network).toBe("xbt");
    const kept = withAccountFormType(blake, "bank_cash", "EUR");
    expect(kept.network).toBe("xbt");
  });
});
