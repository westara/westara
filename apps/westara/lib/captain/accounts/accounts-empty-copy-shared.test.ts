import { describe, expect, it } from "vitest";

import {
  accountsEmptyCtaLayout,
  accountsFocusCopyVariant,
  resolveAccountsCreateDescription,
  resolveAccountsEmptyDescription,
} from "@/lib/captain/accounts/accounts-empty-copy-shared";

describe("accountsFocusCopyVariant", () => {
  it("maps focus to copy variant", () => {
    expect(accountsFocusCopyVariant("unified")).toBe("unified");
    expect(accountsFocusCopyVariant("household")).toBe("household");
    expect(accountsFocusCopyVariant("portfolio")).toBe("portfolio");
  });
});

describe("resolveAccountsEmptyDescription", () => {
  const copy = {
    description: "unified line",
    descriptionHousehold: "household line",
    descriptionPortfolio: "portfolio line",
  };

  it("returns unified by default", () => {
    expect(resolveAccountsEmptyDescription(copy, "unified")).toBe(
      "unified line",
    );
  });

  it("returns focus-specific when present", () => {
    expect(resolveAccountsEmptyDescription(copy, "household")).toBe(
      "household line",
    );
    expect(resolveAccountsEmptyDescription(copy, "portfolio")).toBe(
      "portfolio line",
    );
  });

  it("falls back to unified when focus key missing", () => {
    expect(
      resolveAccountsEmptyDescription(
        { description: "only unified" },
        "household",
      ),
    ).toBe("only unified");
  });
});

describe("accountsEmptyCtaLayout", () => {
  it("puts Bank verbinden gold and manual outline on Solo trial when AIS is live", () => {
    expect(accountsEmptyCtaLayout(true, true)).toEqual({
      bankOffer: "connect",
      showBankConnect: true,
      showStatementImport: false,
      manualVariant: "outline",
    });
  });

  it("shows upgrade after trial when AIS is live but the household is not entitled", () => {
    expect(accountsEmptyCtaLayout(true, false)).toEqual({
      bankOffer: "upgrade",
      showBankConnect: false,
      showStatementImport: false,
      manualVariant: "gold",
    });
  });

  it("offers the file import, not Bank verbinden, when AIS is off (2026-12-22)", () => {
    // The note says live sync is not available and file import stays: a
    // „Bank verbinden“ button beside it contradicted the note.
    expect(accountsEmptyCtaLayout(false, true)).toEqual({
      bankOffer: "unavailable",
      showBankConnect: false,
      showStatementImport: true,
      manualVariant: "gold",
    });
  });

  it("omits the bank path when Free and AIS is off", () => {
    expect(accountsEmptyCtaLayout(false, false)).toEqual({
      bankOffer: "omit",
      showBankConnect: false,
      showStatementImport: false,
      manualVariant: "gold",
    });
  });
});

describe("resolveAccountsCreateDescription", () => {
  it("picks create description by focus", () => {
    const copy = {
      descriptionCreate: "create unified",
      descriptionCreateHousehold: "create household",
      descriptionCreatePortfolio: "create portfolio",
    };
    expect(resolveAccountsCreateDescription(copy, "portfolio")).toBe(
      "create portfolio",
    );
  });
});
