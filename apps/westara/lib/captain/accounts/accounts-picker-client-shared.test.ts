import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  accountBankDetailsLine,
  accountIdentitySubtitle,
  accountListBankDetailsLine,
  accountListLast4Meta,
  accountMobileListIdentity,
  accountNameOwnerOptionLabel,
  accountOptionLabel,
  accountPickerDropdownLabel,
  accountSpendIdentityLine,
  mapSheetLinkedAccountLabel,
  mapSheetPickerAccountTitle,
  mapSheetPickerOwnerGroups,
  mapSheetPickerScanOrder,
  toFleetAccount,
} from "@/lib/captain/accounts/accounts-picker-client-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";

function row(overrides: Partial<AccountSettingsRow> = {}): AccountSettingsRow {
  return {
    id: "a1",
    name: "Giro",
    slug: "giro",
    accountType: "bank_cash",
    nativeCurrency: "EUR",
    ownerLabel: null,
    attribution: "unassigned",
    color: null,
    connectionStatus: "manual",
    isActive: true,
    iban: "DE89370400440532013000",
    ibanLast4: "3000",
    hasStoredFullIban: true,
    institutionName: "Volksbank",
    externalRef: null,
    network: null,
    notes: null,
    positionCount: 0,
    btcQuantity: 0,
    totalValue: 0,
    costBasisBase: 0,
    transactionCount: 0,
    netFlowEur: 0,
    cashValue: 0,
    btcValue: 0,
    equitiesValue: 0,
    ...overrides,
  };
}

describe("accountIdentitySubtitle", () => {
  it("joins institution and last4", () => {
    expect(
      accountIdentitySubtitle({
        institutionName: "Volksbank",
        ibanLast4: "3000",
      }),
    ).toBe("Volksbank · ····3000");
  });

  it("falls back to owner when no institution/iban", () => {
    expect(
      accountIdentitySubtitle({
        ownerLabel: "Max",
      }),
    ).toBe("Max");
  });

  it("returns null when empty", () => {
    expect(accountIdentitySubtitle({})).toBeNull();
  });
});

describe("accountMobileListIdentity", () => {
  it("returns trimmed owner (Inhaber)", () => {
    expect(accountMobileListIdentity({ ownerLabel: "Max" })).toBe("Max");
  });

  it("returns null when no owner", () => {
    expect(accountMobileListIdentity({ ownerLabel: null })).toBeNull();
    expect(accountMobileListIdentity({ ownerLabel: "  " })).toBeNull();
  });

  it("returns null when empty", () => {
    expect(accountMobileListIdentity({})).toBeNull();
  });
});

describe("accountBankDetailsLine", () => {
  it("joins institution and last4", () => {
    expect(
      accountBankDetailsLine({
        institutionName: "Volksbank",
        ibanLast4: "3000",
      }),
    ).toBe("Volksbank · ····3000");
  });

  it("returns null without bankdaten", () => {
    expect(accountBankDetailsLine({})).toBeNull();
  });
});

describe("accountListBankDetailsLine", () => {
  it("hides bankdaten already in an AIS default name", () => {
    expect(
      accountListBankDetailsLine({
        name: "Musterbank eG · 0043",
        institutionName: "Musterbank eG",
        ibanLast4: "0043",
      }),
    ).toBeNull();
  });

  it("hides the legal name when the title already has the short bank", () => {
    expect(
      accountListBankDetailsLine({
        name: "NB · Revolut Bank · 3307",
        institutionName: "Revolut Bank, Zweiniederlassung Deutschland",
        ibanLast4: "3307",
      }),
    ).toBeNull();
    expect(
      accountListBankDetailsLine({
        name: "NB · VR Bank Cash · 0042",
        institutionName: "VR Bank Musterstadt eG",
        ibanLast4: "0042",
      }),
    ).toBeNull();
  });

  it("keeps institution when the title is a product + last4", () => {
    expect(
      accountListBankDetailsLine({
        name: "Giro · 0043",
        institutionName: "Musterbank eG",
        ibanLast4: "0043",
      }),
    ).toBe("Musterbank eG");
  });

  it("shows full bankdaten under a product name", () => {
    expect(
      accountListBankDetailsLine({
        name: "Giro",
        institutionName: "Volksbank",
        ibanLast4: "3000",
      }),
    ).toBe("Volksbank · ····3000");
  });

  it("formats last-4 as a standalone meta mark", () => {
    expect(accountListLast4Meta("0043")).toBe("····0043");
    expect(accountListLast4Meta(" 3307 ")).toBe("····3307");
    expect(accountListLast4Meta(null)).toBeNull();
    expect(accountListLast4Meta("")).toBeNull();
  });

  it("puts last-4 on meta when the visible title already dropped it", () => {
    expect(
      accountListBankDetailsLine({
        name: "Kontokorrent",
        institutionName: "Musterbank eG",
        ibanLast4: "0043",
      }),
    ).toBe("Musterbank eG · ····0043");
    expect(
      accountListBankDetailsLine({
        name: "Revolut Bank",
        institutionName: "Revolut Bank, Zweiniederlassung Deutschland",
        ibanLast4: "3307",
      }),
    ).toBe("····3307");
  });
});

describe("accountNameOwnerOptionLabel", () => {
  it("joins name, owner, and last4", () => {
    expect(
      accountNameOwnerOptionLabel({
        name: "Giro",
        ownerLabel: "Max",
        ibanLast4: "1100",
      }),
    ).toBe("Giro · Max · ····1100");
  });

  it("falls back to last4 when owner is empty", () => {
    expect(
      accountNameOwnerOptionLabel({
        name: "VR Bank Cash",
        ownerLabel: null,
        ibanLast4: "0042",
      }),
    ).toBe("VR Bank Cash · ····0042");
  });

  it("uses name alone when nothing else is set", () => {
    expect(accountNameOwnerOptionLabel({ name: "Bargeldreserve" })).toBe(
      "Bargeldreserve",
    );
  });

  it("does not repeat last4 already in the compact AIS name", () => {
    expect(
      accountNameOwnerOptionLabel({
        name: "Kontokorrent · MB 0042",
        ownerLabel: "Max Beispiel",
        ibanLast4: "0042",
      }),
    ).toBe("Kontokorrent · MB 0042 · Max Beispiel");
    expect(
      accountOptionLabel({
        name: "Kontokorrent · MB 0042",
        institutionName: "VR Bank",
        ibanLast4: "0042",
      }),
    ).toBe("Kontokorrent · MB 0042 · VR Bank");
  });
});

describe("mapSheetLinkedAccountLabel", () => {
  it("drops initials and last4, then adds the owner once", () => {
    expect(
      mapSheetLinkedAccountLabel({
        name: "Kontokorrent · NB 0042",
        ownerLabel: "Nina Beispiel",
        ibanLast4: "0042",
      }),
    ).toBe("Kontokorrent · Nina Beispiel");
    expect(
      mapSheetLinkedAccountLabel({
        name: "Kreditkartenkonto · NB 0042",
        ownerLabel: "Nina Beispiel",
        ibanLast4: "0042",
      }),
    ).toBe("Kreditkartenkonto · Nina Beispiel");
  });

  it("does not repeat an owner already in the title or a dotted last4", () => {
    expect(
      mapSheetLinkedAccountLabel({
        name: "Depot · Nina Beispiel",
        ownerLabel: "Nina Beispiel",
        ibanLast4: "0042",
      }),
    ).toBe("Depot · Nina Beispiel");
    expect(
      mapSheetLinkedAccountLabel({
        name: "Depot",
        ownerLabel: "Nina Beispiel",
        ibanLast4: "0042",
      }),
    ).toBe("Depot · Nina Beispiel");
  });
});

describe("mapSheetPickerAccountTitle", () => {
  it("keeps the product and leaves owner and last4 off the title", () => {
    expect(
      mapSheetPickerAccountTitle({
        name: "Kontokorrent · NB 6620",
        ownerLabel: "Nina Beispiel",
        ibanLast4: "6620",
      }),
    ).toBe("Kontokorrent");
    expect(
      mapSheetPickerAccountTitle({
        name: "Portemonnaie Max Beispiel",
        ownerLabel: "Max Beispiel",
      }),
    ).toBe("Portemonnaie");
    expect(
      mapSheetPickerAccountTitle({
        name: "Depot · Nina Beispiel",
        ownerLabel: "Nina Beispiel",
        ibanLast4: "6620",
      }),
    ).toBe("Depot");
  });
});

describe("mapSheetPickerOwnerGroups", () => {
  it("puts the bank holder first and keeps each owner's order", () => {
    const groups = mapSheetPickerOwnerGroups(
      [
        { id: "nb-giro", ownerLabel: "Nina Beispiel" },
        { id: "mb-term", ownerLabel: "Max Beispiel" },
        { id: "ab-giro", ownerLabel: "Anna Berger" },
        { id: "mb-giro", ownerLabel: "Max Beispiel" },
        { id: "none", ownerLabel: null },
      ],
      "Max Beispiel",
    );
    expect(groups.map((group) => group.owner)).toEqual([
      "Max Beispiel",
      "Anna Berger",
      "Nina Beispiel",
      null,
    ]);
    expect(groups[0]?.rows.map((row) => row.id)).toEqual([
      "mb-term",
      "mb-giro",
    ]);
  });
});

describe("mapSheetPickerScanOrder", () => {
  it("lifts the product being mapped and keeps the other rows in order", () => {
    const rows = [
      {
        name: "Kontokorrent · MB 6621",
        ownerLabel: "Max Beispiel",
        ibanLast4: "6621",
      },
      {
        name: "Termineinlage · MB 6621",
        ownerLabel: "Max Beispiel",
        ibanLast4: "6621",
      },
      {
        name: "Kreditkartenkonto · MB 6621",
        ownerLabel: "Max Beispiel",
        ibanLast4: "6621",
      },
      { name: "Portemonnaie Max Beispiel", ownerLabel: "Max Beispiel" },
    ];
    expect(
      mapSheetPickerScanOrder(rows, "Termineinlage").map((row) => row.name),
    ).toEqual([
      "Termineinlage · MB 6621",
      "Kontokorrent · MB 6621",
      "Kreditkartenkonto · MB 6621",
      "Portemonnaie Max Beispiel",
    ]);
    expect(mapSheetPickerScanOrder(rows, "Depot")).toEqual(rows);
  });
});

describe("accountSpendIdentityLine", () => {
  it("joins name, institution, and last4", () => {
    expect(
      accountSpendIdentityLine({
        name: "Giro",
        institutionName: "Volksbank",
        ibanLast4: "3000",
      }),
    ).toBe("Giro · Volksbank · ····3000");
  });

  it("adds owner when it is not already in the name", () => {
    expect(
      accountSpendIdentityLine({
        name: "Giro",
        ownerLabel: "Max",
        ibanLast4: "1100",
      }),
    ).toBe("Giro · Max · ····1100");
  });

  it("does not repeat bankdaten already in an AIS default name", () => {
    expect(
      accountSpendIdentityLine({
        name: "Musterbank eG · 0043",
        institutionName: "Musterbank eG",
        ibanLast4: "0043",
      }),
    ).toBe("Musterbank eG · 0043");
  });
});

describe("accountPickerDropdownLabel", () => {
  const snippets = new URL("../../i18n/namespace-snippets/", import.meta.url);

  it("names Bitcoin BTC, Bitcoin XBT, and the fiat tin apart in every locale", () => {
    const files = readdirSync(snippets).filter(
      (name) =>
        name.startsWith("budget-fleet-logbook-") && name.endsWith(".json"),
    );
    expect(files.length).toBeGreaterThanOrEqual(11);
    for (const file of files) {
      const json = JSON.parse(
        readFileSync(new URL(file, snippets), "utf8"),
      ) as {
        accounts: {
          table: { btcWallet: string; xbtWallet: string; fiatWallet: string };
          typesList: { btcWallet: string };
        };
      };
      const btc = json.accounts.table.btcWallet;
      const xbt = json.accounts.table.xbtWallet;
      const fiat = json.accounts.table.fiatWallet;
      const bare = json.accounts.typesList.btcWallet;
      expect(btc).toMatch(/BTC/);
      expect(btc).not.toMatch(/XBT/);
      expect(xbt).toMatch(/XBT/);
      expect(xbt).not.toMatch(/XBT\*/);
      expect(fiat).not.toMatch(/BTC|XBT/);
      expect(new Set([btc, xbt, fiat]).size).toBe(3);
      expect(bare).not.toMatch(/XBT/);
      const locale = file.slice(
        "budget-fleet-logbook-".length,
        -".json".length,
      );
      const messages = JSON.parse(
        readFileSync(
          new URL(`../../../messages/${locale}.json`, import.meta.url),
          "utf8",
        ),
      ) as {
        accounts: {
          table: { btcWallet: string; xbtWallet: string; fiatWallet: string };
        };
      };
      expect(messages.accounts.table.btcWallet).toBe(btc);
      expect(messages.accounts.table.xbtWallet).toBe(xbt);
      expect(messages.accounts.table.fiatWallet).toBe(fiat);
      expect(
        accountPickerDropdownLabel({
          displayName: "QA XBT TEMP",
          typeLabel: xbt,
        }),
      ).toBe(`QA XBT TEMP — ${xbt}`);
      expect(
        accountPickerDropdownLabel({
          displayName: "QA BTC",
          typeLabel: btc,
        }),
      ).toBe(`QA BTC — ${btc}`);
    }
    const en = JSON.parse(
      readFileSync(new URL("budget-fleet-logbook-en.json", snippets), "utf8"),
    ) as {
      accounts: {
        table: { btcWallet: string; xbtWallet: string; fiatWallet: string };
      };
    };
    expect(en.accounts.table).toMatchObject({
      btcWallet: "Bitcoin BTC",
      xbtWallet: "Bitcoin XBT",
      fiatWallet: "Portemonnaie",
    });
    const ru = JSON.parse(
      readFileSync(new URL("budget-fleet-logbook-ru.json", snippets), "utf8"),
    ) as { accounts: { table: { xbtWallet: string } } };
    expect(
      accountPickerDropdownLabel({
        displayName: "QA XBT TEMP",
        typeLabel: ru.accounts.table.xbtWallet,
      }),
    ).toBe("QA XBT TEMP — Bitcoin XBT");
  });

  it("wires the booking dialog through the Bitcoin XBT row label and the account network", () => {
    const picker = readFileSync(
      new URL(
        "../../../components/captain/accounts/account-picker.tsx",
        import.meta.url,
      ),
      "utf8",
    );
    const form = readFileSync(
      new URL(
        "../../../hooks/use-logbook-transaction-form-state.ts",
        import.meta.url,
      ),
      "utf8",
    );
    expect(picker).toContain("accountRowTypeLabel");
    expect(picker).toContain("accountPickerDropdownLabel");
    expect(form).toContain("network: account.network");
  });
});

describe("accountOptionLabel", () => {
  it("prefixes identity to the name", () => {
    expect(
      accountOptionLabel({
        name: "Giro",
        institutionName: "Volksbank",
        ibanLast4: "3000",
      }),
    ).toBe("Giro · Volksbank · ····3000");
  });

  it("shows München when the stored name has a replacement char", () => {
    expect(
      accountOptionLabel({
        name: "Paul Zimmer",
        institutionName: "Musterbank M\uFFFDnchen eG",
      }),
    ).toBe("Paul Zimmer · Musterbank München eG");
  });

  it("uses name alone when no identity", () => {
    expect(accountOptionLabel({ name: "Depot" })).toBe("Depot");
  });
});

describe("toFleetAccount", () => {
  it("carries identity fields for pickers", () => {
    expect(toFleetAccount(row())).toMatchObject({
      id: "a1",
      name: "Giro",
      institutionName: "Volksbank",
      ibanLast4: "3000",
    });
    expect(
      toFleetAccount(
        row({
          hasEtoroConnect: true,
          hasWatchOnly: true,
          connectionStatus: "connected",
        }),
      ),
    ).toMatchObject({
      hasEtoroConnect: true,
      hasBtcWatchConnection: true,
      connectionStatus: "connected",
    });
  });
});
