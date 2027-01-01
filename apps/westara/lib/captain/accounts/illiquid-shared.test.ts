import { describe, expect, it } from "vitest";
import {
  accountTypeColumnClears,
  formatLandAreaAmount,
  ILLIQUID_ACCOUNT_TYPES,
  illiquidCreateValueAsOf,
  illiquidCurrencyFieldVisible,
  illiquidFormAccountType,
  illiquidIncludeForFormPick,
  illiquidIncludeForTypePick,
  illiquidIncludeInTotalDefault,
  illiquidListDisplayValue,
  illiquidPhysicalMetaForType,
  illiquidTypeForAccountPatch,
  illiquidWriteBlocked,
  isIlliquidAccountType,
  isIlliquidPickerAccountType,
  isLoanEligibleOther,
  landAreaDisplay,
  landAreaInputForUnit,
  landAreaM2FromInput,
  nextIlliquidIncludeInTotal,
  parseIlliquidPhysicalMeta,
  parseOptionalYearBuilt,
  remainingPrincipalWriteAllowed,
  valuablePreciousMetalWhisperKeys,
} from "@/lib/captain/accounts/illiquid-shared";

describe("isIlliquidAccountType", () => {
  it("is true only for the four types", () => {
    for (const type of ILLIQUID_ACCOUNT_TYPES) {
      expect(isIlliquidAccountType(type)).toBe(true);
    }
    expect(isIlliquidAccountType("other")).toBe(false);
    expect(isIlliquidAccountType("bank_cash")).toBe(false);
    expect(isIlliquidAccountType("bank_portfolio")).toBe(false);
    expect(isIlliquidAccountType(null)).toBe(false);
  });
});

describe("illiquid picker type", () => {
  it("hides property and maps it to home for the form", () => {
    expect(isIlliquidPickerAccountType("home")).toBe(true);
    expect(isIlliquidPickerAccountType("property")).toBe(false);
    expect(isIlliquidPickerAccountType("vehicle")).toBe(true);
    expect(illiquidFormAccountType("property")).toBe("home");
    expect(illiquidFormAccountType("home")).toBe("home");
    expect(illiquidFormAccountType("vehicle")).toBe("vehicle");
  });
});

describe("illiquidIncludeInTotalDefault", () => {
  it("is off by default for every illiquid type", () => {
    expect(illiquidIncludeInTotalDefault("home")).toBe(false);
    expect(illiquidIncludeInTotalDefault("property")).toBe(false);
    expect(illiquidIncludeInTotalDefault("vehicle")).toBe(false);
    expect(illiquidIncludeInTotalDefault("valuable")).toBe(false);
    expect(illiquidIncludeInTotalDefault("other")).toBe(false);
  });
});

describe("nextIlliquidIncludeInTotal", () => {
  it("keeps the toggle when changing among the four", () => {
    expect(
      nextIlliquidIncludeInTotal({
        fromType: "home",
        toType: "property",
        current: false,
      }),
    ).toBe(false);
    expect(
      nextIlliquidIncludeInTotal({
        fromType: "property",
        toType: "home",
        current: true,
      }),
    ).toBe(true);
  });

  it("defaults include to false on the first Sachwert pick for every type", () => {
    expect(
      illiquidIncludeForTypePick({
        firstPick: true,
        fromType: "home",
        toType: "valuable",
        current: true,
      }),
    ).toBe(false);
    expect(
      illiquidIncludeForTypePick({
        firstPick: true,
        fromType: "home",
        toType: "home",
        current: true,
      }),
    ).toBe(false);
    expect(
      illiquidIncludeForTypePick({
        firstPick: false,
        fromType: "home",
        toType: "valuable",
        current: true,
      }),
    ).toBe(true);
  });

  it("stamps today on a new Sachwert and keeps a date that is already set", () => {
    expect(
      illiquidCreateValueAsOf({
        accountType: "valuable",
        current: "",
        today: "2026-10-14",
      }),
    ).toBe("2026-10-14");
    expect(
      illiquidCreateValueAsOf({
        accountType: "home",
        current: "2020-01-01",
        today: "2026-10-14",
      }),
    ).toBe("2020-01-01");
    expect(
      illiquidCreateValueAsOf({
        accountType: "bank_cash",
        current: "",
        today: "2026-10-14",
      }),
    ).toBe("");
  });

  it("shows currency only when the book or the value is not EUR", () => {
    expect(illiquidCurrencyFieldVisible("EUR", "EUR")).toBe(false);
    expect(illiquidCurrencyFieldVisible("EUR", "CHF")).toBe(true);
    expect(illiquidCurrencyFieldVisible("USD", "USD")).toBe(true);
  });

  it("defaults include to false when entering any of the four", () => {
    expect(
      nextIlliquidIncludeInTotal({
        fromType: "bank_cash",
        toType: "home",
        current: true,
      }),
    ).toBe(false);
    expect(
      nextIlliquidIncludeInTotal({
        fromType: "bank_cash",
        toType: "vehicle",
        current: true,
      }),
    ).toBe(false);
  });
});

describe("illiquidWriteBlocked", () => {
  it("blocks the four when the module is off", () => {
    expect(illiquidWriteBlocked(false, "home")).toBe(true);
    expect(illiquidWriteBlocked(true, "home")).toBe(false);
    expect(illiquidWriteBlocked(false, "bank_cash")).toBe(false);
  });
});

describe("isLoanEligibleOther", () => {
  it("accepts a loan type, an AIS loan, and manual other", () => {
    expect(isLoanEligibleOther({ accountType: "loan" })).toBe(true);
    expect(
      isLoanEligibleOther({ accountType: "loan", remoteKind: "membership" }),
    ).toBe(true);
    expect(
      isLoanEligibleOther({ accountType: "other", remoteKind: "loan" }),
    ).toBe(true);
    expect(isLoanEligibleOther({ accountType: "other" })).toBe(true);
    expect(
      isLoanEligibleOther({ accountType: "other", remoteKind: null }),
    ).toBe(true);
  });

  it("refuses membership, cash, depot, and illiquid", () => {
    expect(
      isLoanEligibleOther({
        accountType: "other",
        remoteKind: "membership",
      }),
    ).toBe(false);
    expect(isLoanEligibleOther({ accountType: "membership" })).toBe(false);
    expect(isLoanEligibleOther({ accountType: "bank_cash" })).toBe(false);
    expect(isLoanEligibleOther({ accountType: "home" })).toBe(false);
    expect(remainingPrincipalWriteAllowed({ accountType: "bank_cash" })).toBe(
      false,
    );
    expect(remainingPrincipalWriteAllowed({ accountType: "loan" })).toBe(true);
    expect(
      remainingPrincipalWriteAllowed({
        accountType: "other",
        remoteKind: "loan",
      }),
    ).toBe(false);
    expect(
      remainingPrincipalWriteAllowed({
        accountType: "other",
        remoteKind: "membership",
      }),
    ).toBe(false);
    expect(
      remainingPrincipalWriteAllowed({
        accountType: "other",
      }),
    ).toBe(false);
  });
});

describe("accountTypeColumnClears", () => {
  // Darlehensbetrag has the same loan-only CHECK (0210), so it clears too.
  it("nulls remaining principal when leaving other so CHECKs cannot 500", () => {
    expect(
      accountTypeColumnClears({ fromType: "loan", toType: "bank_cash" }),
    ).toEqual({
      remainingPrincipal: null,
      remainingPrincipalAsOf: null,
      originalPrincipal: null,
    });
    expect(
      accountTypeColumnClears({ fromType: "other", toType: "bank_cash" }),
    ).toEqual({
      remainingPrincipal: null,
      remainingPrincipalAsOf: null,
      originalPrincipal: null,
    });
    expect(
      accountTypeColumnClears({ fromType: "other", toType: "loan" }),
    ).toEqual({});
    expect(
      accountTypeColumnClears({ fromType: "loan", toType: "other" }),
    ).toEqual({
      remainingPrincipal: null,
      remainingPrincipalAsOf: null,
      originalPrincipal: null,
    });
    expect(
      accountTypeColumnClears({ fromType: "other", toType: "home" }),
    ).toMatchObject({
      remainingPrincipal: null,
      remainingPrincipalAsOf: null,
      originalPrincipal: null,
      includeInTotal: false,
    });
  });

  it("nulls illiquid columns when leaving the four", () => {
    expect(
      accountTypeColumnClears({ fromType: "home", toType: "bank_cash" }),
    ).toEqual({
      yourValue: null,
      valueAsOf: null,
      purchaseAmount: null,
      purchaseDate: null,
      linkedLoanAccountId: null,
      illiquidMeta: null,
      includeInTotal: false,
    });
  });

  it("re-defaults include when entering the four", () => {
    expect(
      accountTypeColumnClears({ fromType: "bank_cash", toType: "vehicle" }),
    ).toEqual({ includeInTotal: false });
    expect(
      accountTypeColumnClears({ fromType: "other", toType: "home" })
        .includeInTotal,
    ).toBe(false);
  });
});

describe("illiquidListDisplayValue", () => {
  it("returns your value when set, including 0 — never Istwerte", () => {
    expect(illiquidListDisplayValue({ yourValue: 450_000 })).toBe(450_000);
    expect(illiquidListDisplayValue({ yourValue: 0 })).toBe(0);
    expect(illiquidListDisplayValue({ yourValue: "1200.50" })).toBe(1200.5);
    expect(illiquidListDisplayValue({ yourValue: null })).toBeNull();
    expect(illiquidListDisplayValue({})).toBeNull();
    expect(illiquidListDisplayValue({ yourValue: -1 })).toBeNull();
  });
});

describe("illiquid physical meta", () => {
  it("parses known keys and drops junk", () => {
    expect(
      parseIlliquidPhysicalMeta({
        livingSpaceM2: 92,
        yearBuilt: 1978,
        mileageKm: "12000",
        extra: true,
      }),
    ).toEqual({
      livingSpaceM2: 92,
      yearBuilt: 1978,
      mileageKm: 12_000,
    });
    expect(parseOptionalYearBuilt(1799)).toBeNull();
    expect(parseOptionalYearBuilt(2010.5)).toBeNull();
  });

  it("keeps only keys for the type", () => {
    const meta = {
      livingSpaceM2: 80,
      yearBuilt: 1990,
      mileageKm: 40_000,
    };
    expect(illiquidPhysicalMetaForType(meta, "home")).toEqual({
      livingSpaceM2: 80,
      yearBuilt: 1990,
    });
    expect(illiquidPhysicalMetaForType(meta, "vehicle")).toEqual({
      mileageKm: 40_000,
    });
    expect(illiquidPhysicalMetaForType(meta, "valuable")).toBeNull();
  });

  it("keeps metal notes on a valuable and strips them elsewhere", () => {
    expect(
      parseIlliquidPhysicalMeta({
        metal: "Gold",
        form: "physical_coin",
        weightGrams: "31.103",
        fineness: 999,
        certificate_etc: true,
      }),
    ).toEqual({
      metal: "gold",
      form: "physical_coin",
      weightGrams: 31.103,
      fineness: 999,
    });
    expect(
      parseIlliquidPhysicalMeta({
        metal: "copper",
        form: "certificate_etc",
        fineness: 999.9,
        weightGrams: -1,
      }),
    ).toEqual({});
    const notes = {
      metal: "gold" as const,
      form: "physical_bar" as const,
      weightGrams: 100,
      fineness: 999,
      livingSpaceM2: 40,
    };
    expect(illiquidPhysicalMetaForType(notes, "valuable")).toEqual({
      metal: "gold",
      form: "physical_bar",
      weightGrams: 100,
      fineness: 999,
    });
    expect(illiquidPhysicalMetaForType(notes, "home")).toEqual({
      livingSpaceM2: 40,
    });
    expect(illiquidPhysicalMetaForType(notes, "vehicle")).toBeNull();
    expect(
      illiquidPhysicalMetaForType(
        { ...notes, itemKind: "misc", miscKind: "art" },
        "valuable",
      ),
    ).toEqual({ itemKind: "misc", miscKind: "art" });
    expect(
      illiquidPhysicalMetaForType({ itemKind: "misc" }, "valuable"),
    ).toEqual({ itemKind: "misc" });
    expect(
      parseIlliquidPhysicalMeta({
        itemKind: "Misc",
        miscKind: "machinery",
        metal: "gold",
      }),
    ).toEqual({
      itemKind: "misc",
      miscKind: "machinery",
      metal: "gold",
    });
    expect(
      parseIlliquidPhysicalMeta({ itemKind: "other", miscKind: "watch" }),
    ).toEqual({});
    expect(valuablePreciousMetalWhisperKeys(notes)).toEqual({
      metal: "gold",
      form: "physical_bar",
    });
    expect(
      valuablePreciousMetalWhisperKeys({ weightGrams: 10, fineness: 999 }),
    ).toBeNull();
  });

  it("keeps a land site on home even when use and area are empty", () => {
    expect(
      parseIlliquidPhysicalMeta({
        siteKind: "Land",
        landUse: "arable",
        landAreaM2: 24_000,
        livingSpaceM2: 80,
        yearBuilt: 1990,
      }),
    ).toEqual({
      siteKind: "land",
      landUse: "arable",
      landAreaM2: 24_000,
      livingSpaceM2: 80,
      yearBuilt: 1990,
    });
    expect(
      illiquidPhysicalMetaForType(
        {
          siteKind: "land",
          landUse: "arable",
          landAreaM2: 24_000,
          livingSpaceM2: 80,
          yearBuilt: 1990,
        },
        "home",
      ),
    ).toEqual({
      siteKind: "land",
      landUse: "arable",
      landAreaM2: 24_000,
    });
    expect(illiquidPhysicalMetaForType({ siteKind: "land" }, "home")).toEqual({
      siteKind: "land",
    });
    expect(
      illiquidPhysicalMetaForType(
        { siteKind: "land", landUse: "forest", landAreaM2: 800 },
        "vehicle",
      ),
    ).toBeNull();
    expect(
      illiquidPhysicalMetaForType(
        {
          siteKind: "land",
          landUse: "arable",
          landAreaM2: 24_000,
          livingSpaceM2: 40,
        },
        "property",
      ),
    ).toEqual({
      siteKind: "land",
      landUse: "arable",
      landAreaM2: 24_000,
    });
    const building = parseIlliquidPhysicalMeta({
      landUse: "grass",
      landAreaM2: 24_000,
      livingSpaceM2: 90,
    });
    expect(illiquidPhysicalMetaForType(building, "home")).toEqual({
      livingSpaceM2: 90,
    });
  });

  it("stores hectares as square metres and whispers hectares", () => {
    expect(landAreaM2FromInput(2.4, "ha")).toBe(24_000);
    expect(landAreaM2FromInput(800, "m2")).toBe(800);
    expect(landAreaM2FromInput(0, "ha")).toBeNull();
    expect(landAreaDisplay(24_000)).toEqual({ amount: 2.4, unit: "ha" });
    expect(landAreaDisplay(800)).toEqual({ amount: 800, unit: "m2" });
    expect(formatLandAreaAmount(24_000, "de")).toBe("2,4 ha");
    expect(formatLandAreaAmount(800, "de")).toBe("800 m²");
    expect(landAreaInputForUnit(2.4, "ha", "m2")).toBe("24000");
    expect(landAreaInputForUnit(24_000, "m2", "ha")).toBe("2.4");
    expect(
      illiquidIncludeForFormPick({
        firstPick: true,
        toPick: "land",
        current: true,
      }),
    ).toBe(false);
    for (const pick of ["home", "land", "vehicle", "valuable", "misc"]) {
      expect(
        illiquidIncludeForFormPick({
          firstPick: true,
          toPick: pick,
          current: true,
        }),
        pick,
      ).toBe(false);
    }
    expect(
      illiquidIncludeForFormPick({
        firstPick: false,
        toPick: "vehicle",
        current: true,
      }),
    ).toBe(true);
    expect(
      illiquidIncludeForFormPick({
        firstPick: true,
        toPick: "home",
        current: true,
      }),
    ).toBe(false);
    expect(
      illiquidIncludeForFormPick({
        firstPick: false,
        toPick: "land",
        current: false,
      }),
    ).toBe(false);
  });
});

describe("illiquidTypeForAccountPatch", () => {
  it("flags an omitted-accountType PATCH on an existing Sachwert", () => {
    for (const stored of ["home", "property", "vehicle", "valuable"]) {
      const touched = illiquidTypeForAccountPatch({
        storedAccountType: stored,
      });
      expect(touched).toBe(stored);
      expect(illiquidWriteBlocked(false, touched)).toBe(true);
      expect(illiquidWriteBlocked(true, touched)).toBe(false);
    }
  });

  it("allows PATCH on non-illiquid accounts when module is off", () => {
    const touched = illiquidTypeForAccountPatch({
      storedAccountType: "bank_cash",
    });
    expect(touched).toBeNull();
    expect(illiquidWriteBlocked(false, touched)).toBe(false);
  });
});
