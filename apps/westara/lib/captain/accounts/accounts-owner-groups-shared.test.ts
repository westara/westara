import { describe, expect, it } from "vitest";

import {
  accountBankClusterKey,
  accountListTitleName,
  accountNameCoversInstitution,
  accountNameSortLabel,
  accountOwnerChipLabels,
  accountOwnerDroppableId,
  accountOwnerGroupKey,
  accountOwnerLabelsMatch,
  accountOwnerMatchKey,
  accountsHaveMultipleBanks,
  accountsHaveMultipleOwners,
  groupAccountsByBank,
  groupAccountsByOwner,
  inferBankFromAccountName,
  resolveAccountOwnerMove,
  sortAccountsByBankThenName,
  stripTrailingIbanLast4,
} from "@/lib/captain/accounts/accounts-owner-groups-shared";

describe("accountOwnerGroupKey", () => {
  it("trims and treats blanks as unassigned", () => {
    expect(accountOwnerGroupKey("  Max Beispiel ")).toBe("Max Beispiel");
    expect(accountOwnerGroupKey("")).toBe("");
    expect(accountOwnerGroupKey("   ")).toBe("");
    expect(accountOwnerGroupKey(null)).toBe("");
  });
});

describe("accountOwnerMatchKey", () => {
  it("casefolds named holders and keeps blanks empty", () => {
    expect(accountOwnerMatchKey("  Max Beispiel ")).toBe("beispiel max");
    expect(accountOwnerLabelsMatch("Max Beispiel", "max beispiel")).toBe(true);
    expect(accountOwnerLabelsMatch("Müller", "Mueller")).toBe(true);
    expect(accountOwnerLabelsMatch("Nina Beispiel", "Beispiel, Nina")).toBe(
      true,
    );
    expect(accountOwnerMatchKey("   ")).toBe("");
  });
});

describe("accountsHaveMultipleOwners", () => {
  it("needs two named holders — blanks do not count", () => {
    expect(
      accountsHaveMultipleOwners([
        { ownerLabel: "Max Beispiel" },
        { ownerLabel: "Nina Beispiel" },
      ]),
    ).toBe(true);
    expect(
      accountsHaveMultipleOwners([
        { ownerLabel: "Max Beispiel" },
        { ownerLabel: "max beispiel" },
      ]),
    ).toBe(false);
    expect(
      accountsHaveMultipleOwners([
        { ownerLabel: "Max Beispiel" },
        { ownerLabel: null },
        { ownerLabel: "" },
      ]),
    ).toBe(false);
    expect(accountsHaveMultipleOwners([{ ownerLabel: "Max Beispiel" }])).toBe(
      false,
    );
  });
});

describe("accountOwnerChipLabels", () => {
  it("keeps the first spelling of each Inhaber and drops blanks", () => {
    expect(
      accountOwnerChipLabels([
        { ownerLabel: "  " },
        { ownerLabel: "Max Beispiel" },
        { ownerLabel: "max beispiel" },
        { ownerLabel: null },
        { ownerLabel: "Nina" },
      ]),
    ).toEqual(["Max Beispiel", "Nina"]);
  });
});

describe("inferBankFromAccountName", () => {
  it("reads the visible bank and skips owner initials", () => {
    expect(inferBankFromAccountName("eToro")).toBe("eToro");
    expect(inferBankFromAccountName("eToro · CopyTrader")).toBe("eToro");
    expect(inferBankFromAccountName("MB · Revolut · 5518 USD")).toBe("Revolut");
    expect(inferBankFromAccountName("MB · VR Bank Cash · 0042")).toBe(
      "VR Bank Cash",
    );
  });
});

describe("accountBankClusterKey", () => {
  it("folds long VR Bank legal names onto VR Bank Cash", () => {
    expect(accountBankClusterKey("VR Bank Musterstadt eG")).toBe("vr bank");
    expect(accountBankClusterKey("VR Bank Cash")).toBe("vr bank");
    expect(accountBankClusterKey("eToro")).toBe("etoro");
  });
});

describe("accountNameSortLabel", () => {
  it("strips MB · for A–Z", () => {
    expect(accountNameSortLabel("MB · Geschäftsanteile")).toBe(
      "Geschäftsanteile",
    );
    expect(accountNameSortLabel("eToro · CopyTrader")).toBe(
      "eToro · CopyTrader",
    );
  });
});

describe("stripTrailingIbanLast4", () => {
  it("drops a trailing last-4 and keeps broker suffixes", () => {
    expect(stripTrailingIbanLast4("Kontokorrent · 0043", "0043")).toBe(
      "Kontokorrent",
    );
    expect(stripTrailingIbanLast4("Kontokorrent · MB 0042", "0042")).toBe(
      "Kontokorrent · MB",
    );
    expect(stripTrailingIbanLast4("Revolut Bank · 3307", "3307")).toBe(
      "Revolut Bank",
    );
    expect(stripTrailingIbanLast4("eToro · CopyTrader", "0043")).toBe(
      "eToro · CopyTrader",
    );
    expect(stripTrailingIbanLast4("eToro · USD", null)).toBe("eToro · USD");
    expect(stripTrailingIbanLast4("0043", "0043")).toBe("0043");
  });
});

describe("accountListTitleName", () => {
  it("drops owner initials only when grouped by Inhaber", () => {
    expect(accountListTitleName("NB · Revolut Bank · 3307", true)).toBe(
      "Revolut Bank · 3307",
    );
    expect(accountListTitleName("NB · Revolut Bank · 3307", false)).toBe(
      "NB · Revolut Bank · 3307",
    );
    expect(accountListTitleName("eToro · CopyTrader", true)).toBe(
      "eToro · CopyTrader",
    );
  });

  it("moves matching last-4 off the title after the owner prefix", () => {
    expect(accountListTitleName("NB · Revolut Bank · 3307", true, "3307")).toBe(
      "Revolut Bank",
    );
    expect(accountListTitleName("Kontokorrent · 0043", true, "0043")).toBe(
      "Kontokorrent",
    );
    expect(accountListTitleName("Kontokorrent · MB 0042", true, "0042")).toBe(
      "Kontokorrent",
    );
    expect(accountListTitleName("Kontokorrent · MB 0042", false, "0042")).toBe(
      "Kontokorrent · MB",
    );
    expect(
      accountListTitleName("NB · Revolut Bank · 3307", false, "3307"),
    ).toBe("NB · Revolut Bank");
  });
});

describe("accountNameCoversInstitution", () => {
  it("treats a short bank in the title as covering the legal name", () => {
    expect(
      accountNameCoversInstitution(
        "NB · Revolut Bank · 3307",
        "Revolut Bank, Zweiniederlassung Deutschland",
      ),
    ).toBe(true);
    expect(
      accountNameCoversInstitution(
        "NB · VR Bank Cash · 0042",
        "VR Bank Musterstadt eG",
      ),
    ).toBe(true);
  });

  it("keeps the bank when the title is only a product", () => {
    expect(
      accountNameCoversInstitution(
        "NB · Termineinlage · 0043",
        "Musterbank eG",
      ),
    ).toBe(false);
    expect(accountNameCoversInstitution("Giro · 0043", "Musterbank eG")).toBe(
      false,
    );
  });
});

describe("sortAccountsByBankThenName", () => {
  it("orders by bank then A–Z, with no bank last", () => {
    expect(
      sortAccountsByBankThenName(
        [
          { name: "Visa", institutionName: "VR Bank" },
          { name: "Giro", institutionName: "Commerzbank" },
          { name: "Bargeld", institutionName: null },
          { name: "Depot", institutionName: "Commerzbank" },
          { name: "Spar", institutionName: "vr bank" },
        ],
        "de-DE",
      ).map((row) => row.name),
    ).toEqual(["Depot", "Giro", "Spar", "Visa", "Bargeld"]);
  });

  it("clusters eToro from the title when institutionName is empty", () => {
    expect(
      sortAccountsByBankThenName(
        [
          {
            name: "eToro · CopyTrader",
            institutionName: "eToro",
            accountType: "bank_portfolio",
          },
          {
            name: "MB · Revolut · 5518 USD",
            institutionName: "Revolut",
            accountType: "bank_cash",
          },
          {
            name: "MB · Revolut · 5518 GBP",
            institutionName: "Revolut",
            accountType: "bank_cash",
          },
          {
            name: "MB · Revolut · 5518",
            institutionName: "Revolut",
            accountType: "bank_cash",
          },
          {
            name: "MB · Geschäftsanteile",
            institutionName: "VR Bank Musterstadt eG",
            accountType: "other",
          },
          {
            name: "MB · Kreditkartenkonto",
            institutionName: "VR Bank Musterstadt eG",
            accountType: "bank_cash",
          },
          {
            name: "MB · Termineinlage",
            institutionName: "VR Bank Musterstadt eG",
            accountType: "bank_cash",
          },
          {
            name: "MB · VR Bank Cash · 0042",
            institutionName: "VR Bank Musterstadt eG",
            accountType: "bank_cash",
          },
          {
            name: "MB · VR Portfolio",
            institutionName: "VR Bank Musterstadt eG",
            accountType: "bank_portfolio",
          },
          {
            name: "eToro · USD",
            institutionName: "eToro",
            accountType: "bank_cash",
          },
          {
            name: "eToro",
            institutionName: null,
            accountType: "bank_portfolio",
          },
          {
            name: "MB · BULL Wallet",
            institutionName: null,
            accountType: "btc_wallet",
          },
        ],
        "de-DE",
      ).map((row) => row.name),
    ).toEqual([
      "eToro",
      "eToro · CopyTrader",
      "eToro · USD",
      "MB · Revolut · 5518",
      "MB · Revolut · 5518 GBP",
      "MB · Revolut · 5518 USD",
      "MB · Geschäftsanteile",
      "MB · Kreditkartenkonto",
      "MB · Termineinlage",
      "MB · VR Bank Cash · 0042",
      "MB · VR Portfolio",
      "MB · BULL Wallet",
    ]);
  });
});

describe("accountsHaveMultipleBanks", () => {
  it("needs two named banks — blanks and Bitcoin do not count", () => {
    expect(
      accountsHaveMultipleBanks([
        { name: "Giro", institutionName: "VR Bank", accountType: "bank_cash" },
        {
          name: "Depot",
          institutionName: "Commerzbank",
          accountType: "bank_portfolio",
        },
      ]),
    ).toBe(true);
    expect(
      accountsHaveMultipleBanks([
        { name: "Giro", institutionName: "VR Bank", accountType: "bank_cash" },
        {
          name: "Spar",
          institutionName: "VR Bank Musterstadt eG",
          accountType: "bank_cash",
        },
        { name: "Cash", institutionName: null, accountType: "bank_cash" },
        { name: "Wallet", institutionName: null, accountType: "btc_wallet" },
      ]),
    ).toBe(false);
  });
});

describe("groupAccountsByBank", () => {
  it("clusters one bank, keeps the longer name, and puts no-bank last", () => {
    const groups = groupAccountsByBank(
      [
        {
          name: "Visa",
          institutionName: "VR Bank",
          accountType: "bank_cash",
          totalValue: 10,
        },
        {
          name: "Giro",
          institutionName: "VR Bank Musterstadt eG",
          accountType: "bank_cash",
          totalValue: 20,
        },
        {
          name: "Cash",
          institutionName: null,
          accountType: "bank_cash",
          totalValue: 3,
        },
        {
          name: "Wallet",
          institutionName: null,
          accountType: "btc_exchange",
          totalValue: 5,
        },
        {
          name: "Depot",
          institutionName: "Commerzbank",
          accountType: "bank_portfolio",
          totalValue: 7,
        },
      ],
      { locale: "de-DE" },
    );
    expect(groups.map((group) => group.key)).toEqual([
      "commerzbank",
      "vr bank",
      "",
    ]);
    expect(groups[1]?.label).toBe("VR Bank Musterstadt eG");
    expect(groups[1]?.rows.map((row) => row.name)).toEqual(["Visa", "Giro"]);
    expect(groups[1]?.totalValue).toBe(30);
    expect(groups[2]?.label).toBeNull();
    expect(groups[2]?.rows.map((row) => row.name)).toEqual(["Cash", "Wallet"]);
    expect(groups[2]?.totalValue).toBe(8);
  });

  it("joins a short title to a sibling bank and leaves a lone tin unassigned", () => {
    const groups = groupAccountsByBank([
      {
        name: "eToro · CopyTrader",
        institutionName: "eToro",
        accountType: "bank_portfolio",
        totalValue: 1,
      },
      {
        name: "eToro",
        institutionName: null,
        accountType: "bank_portfolio",
        totalValue: 1,
      },
      {
        name: "Petty Cash",
        institutionName: null,
        accountType: "bank_cash",
        totalValue: 1,
      },
    ]);
    expect(groups.map((group) => group.label)).toEqual(["eToro", null]);
    expect(groups[0]?.rows.map((row) => row.name)).toEqual([
      "eToro · CopyTrader",
      "eToro",
    ]);
    expect(groups[1]?.rows.map((row) => row.name)).toEqual(["Petty Cash"]);
  });

  it("merges legal bank branch variants into their short sibling brand", () => {
    const groups = groupAccountsByBank(
      [
        {
          name: "NB · Revolut Bank · 3307",
          institutionName: "Revolut Bank, Zweigniederlassung Deutschland",
          accountType: "bank_cash",
          totalValue: 40,
        },
        {
          name: "MB · Revolut EUR",
          institutionName: "Revolut",
          accountType: "bank_cash",
          totalValue: 60,
        },
        {
          name: "eToro",
          institutionName: "eToro",
          accountType: "bank_portfolio",
          totalValue: 100,
        },
      ],
      { locale: "de-DE" },
    );
    expect(groups.map((group) => group.key)).toEqual(["etoro", "revolut"]);
    expect(groups[1]?.label).toBe("Revolut");
    expect(groups[1]?.rows.map((row) => row.name)).toEqual([
      "NB · Revolut Bank · 3307",
      "MB · Revolut EUR",
    ]);
    expect(groups[1]?.totalValue).toBe(100);
  });
});

describe("groupAccountsByOwner", () => {
  it("sorts named holders and keeps unassigned last", () => {
    const groups = groupAccountsByOwner(
      [
        { ownerLabel: "Nina Beispiel", name: "Visa", totalValue: 10 },
        { ownerLabel: null, name: "BTC", totalValue: 3 },
        { ownerLabel: "Max Beispiel", name: "Giro", totalValue: 20 },
        { ownerLabel: "Nina Beispiel", name: "Giro", totalValue: 5 },
      ],
      { locale: "de-DE" },
    );
    expect(groups.map((group) => group.key)).toEqual([
      "Max Beispiel",
      "Nina Beispiel",
      "",
    ]);
    expect(groups[0]?.totalValue).toBe(20);
    expect(groups[1]?.rows.map((row) => row.name)).toEqual(["Visa", "Giro"]);
    expect(groups[2]?.label).toBeNull();
    expect(groups[2]?.totalValue).toBe(3);
  });

  it("preserves within-group input order", () => {
    const groups = groupAccountsByOwner([
      { ownerLabel: "Max", name: "Depot", totalValue: 1 },
      { ownerLabel: "Max", name: "Giro", totalValue: 1 },
    ]);
    expect(groups[0]?.rows.map((row) => row.name)).toEqual(["Depot", "Giro"]);
  });

  it("merges case variants and keeps the first spelling", () => {
    const groups = groupAccountsByOwner([
      { ownerLabel: "Max Beispiel", name: "Giro", totalValue: 20 },
      { ownerLabel: "max beispiel", name: "Visa", totalValue: 5 },
      { ownerLabel: "Nina Beispiel", name: "Depot", totalValue: 3 },
    ]);
    expect(groups.map((group) => group.key)).toEqual([
      "Max Beispiel",
      "Nina Beispiel",
    ]);
    expect(groups[0]?.rows.map((row) => row.name)).toEqual(["Giro", "Visa"]);
    expect(groups[0]?.totalValue).toBe(25);
  });

  it("sorts named holders then bank then account A–Z", () => {
    const groups = groupAccountsByOwner(
      sortAccountsByBankThenName(
        [
          {
            ownerLabel: "Nina Beispiel",
            name: "Visa",
            institutionName: "VR Bank",
            totalValue: 1,
          },
          {
            ownerLabel: "Max Beispiel",
            name: "Giro",
            institutionName: "VR Bank",
            totalValue: 1,
          },
          {
            ownerLabel: "Nina Beispiel",
            name: "Depot",
            institutionName: "Commerzbank",
            totalValue: 1,
          },
          {
            ownerLabel: "Max Beispiel",
            name: "Spar",
            institutionName: "Commerzbank",
            totalValue: 1,
          },
        ],
        "de-DE",
      ),
      { locale: "de-DE" },
    );
    expect(groups.map((group) => group.key)).toEqual([
      "Max Beispiel",
      "Nina Beispiel",
    ]);
    expect(groups[0]?.rows.map((row) => row.name)).toEqual(["Spar", "Giro"]);
    expect(groups[1]?.rows.map((row) => row.name)).toEqual(["Depot", "Visa"]);
  });

  it("merges last-name-first bank spelling into one Inhaber", () => {
    const groups = groupAccountsByOwner([
      { ownerLabel: "Nina Beispiel", name: "Giro", totalValue: 1 },
      { ownerLabel: "Beispiel, Nina", name: "Visa", totalValue: 1 },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.label).toBe("Nina Beispiel");
    expect(groups[0]?.rows.map((row) => row.name)).toEqual(["Giro", "Visa"]);
  });
});

describe("resolveAccountOwnerMove", () => {
  it("writes the target Inhaber and no-ops same section", () => {
    expect(
      resolveAccountOwnerMove(
        "Max Beispiel",
        accountOwnerDroppableId("Nina Beispiel"),
      ),
    ).toBe("Nina Beispiel");
    expect(
      resolveAccountOwnerMove(
        "Max Beispiel",
        accountOwnerDroppableId("Max Beispiel"),
      ),
    ).toBeUndefined();
    expect(
      resolveAccountOwnerMove("Max Beispiel", accountOwnerDroppableId("")),
    ).toBeNull();
    expect(resolveAccountOwnerMove("Max Beispiel", "acct-1")).toBeUndefined();
    expect(resolveAccountOwnerMove("Max Beispiel", null)).toBeUndefined();
    expect(
      resolveAccountOwnerMove(
        "max beispiel",
        accountOwnerDroppableId("Max Beispiel"),
      ),
    ).toBeUndefined();
  });
});
