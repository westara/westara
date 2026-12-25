import { describe, expect, it } from "vitest";

import {
  accountsForImportTransactionPicker,
  assertImportTransactionGroupsMapped,
  collectTransactionAccountKeys,
  countTransactionsByAccountKey,
  IMPORT_UNASSIGNED_ACCOUNT_KEY,
  ImportUnmappedTransactionGroupsError,
  isTransactionAccountMappingComplete,
  listUnresolvedImportTransactionKeys,
  resolveImportTransactionAccountId,
  suggestTransactionAccountMapping,
  transactionAccountKey,
  transactionAccountMappingGate,
  workbookAccountNeedsExplicitPick,
} from "@/lib/captain/import/import-transaction-accounts-shared";

const accounts = [
  { id: "a1", name: "Brokerage", accountType: "bank_portfolio" },
  { id: "a2", name: "Kraken", accountType: "btc_exchange" },
];

describe("import transaction account mapping", () => {
  it("counts transactions per workbook account key", () => {
    const counts = countTransactionsByAccountKey([
      { accountName: "Brokerage" },
      { accountName: "Brokerage" },
      { accountName: "" },
      { accountName: "Kraken" },
    ]);
    expect(counts).toEqual({
      Brokerage: 2,
      [IMPORT_UNASSIGNED_ACCOUNT_KEY]: 1,
      Kraken: 1,
    });
  });

  it("collects unique workbook account keys including unassigned", () => {
    const keys = collectTransactionAccountKeys([
      { accountName: "Brokerage" },
      { accountName: "" },
      { accountName: "Brokerage" },
    ]);
    expect(keys).toEqual([IMPORT_UNASSIGNED_ACCOUNT_KEY, "Brokerage"]);
  });

  it("auto-suggests exact and slug matches", () => {
    const mapping = suggestTransactionAccountMapping(
      ["Brokerage", "kraken"],
      accounts,
    );
    expect(mapping.Brokerage).toBe("a1");
    expect(mapping.kraken).toBe("a2");
  });

  it("maps Robinhood workbook groups onto a Robinhood depot", () => {
    const fleet = [
      { id: "rh", name: "Robinhood", accountType: "bank_portfolio" },
      { id: "cash", name: "Giro", accountType: "bank_cash" },
      { id: "btc", name: "Kraken", accountType: "btc_exchange" },
    ];
    const mapping = suggestTransactionAccountMapping(
      ["Robinhood Brokerage", "Robinhood IRA", "Robinhood Crypto"],
      fleet,
    );
    expect(mapping["Robinhood Brokerage"]).toBe("rh");
    expect(mapping["Robinhood IRA"]).toBe("rh");
    expect(mapping["Robinhood Crypto"]).toBe("rh");
    expect(
      accountsForImportTransactionPicker("Robinhood Europe", fleet).map(
        (account) => account.id,
      ),
    ).toEqual(["rh"]);
  });

  it("keeps an end-value depot out of the trade import list", () => {
    const fleet = [
      { id: "trade", name: "VR Depot", accountType: "bank_portfolio" },
      {
        id: "end",
        name: "UnionDepot",
        accountType: "bank_portfolio",
        statementBook: true,
      },
    ];
    expect(
      accountsForImportTransactionPicker("Volksbank Depot", fleet).map(
        (account) => account.id,
      ),
    ).toEqual(["trade"]);
    expect(
      suggestTransactionAccountMapping(["UnionDepot"], fleet).UnionDepot,
    ).toBe("trade");
  });

  it("maps Volksbank workbook key to VR portfolio accounts", () => {
    const mapping = suggestTransactionAccountMapping(
      ["Volksbank Depot"],
      [{ id: "vr1", name: "VR Port MB", accountType: "bank_portfolio" }],
    );
    expect(mapping["Volksbank Depot"]).toBe("vr1");
  });

  it("does not preselect when several depots match the broker", () => {
    const fleet = [
      { id: "nb", name: "VR Port NB", accountType: "bank_portfolio" },
      { id: "mb", name: "VR Port MB", accountType: "bank_portfolio" },
      { id: "other", name: "Comdirect Depot", accountType: "bank_portfolio" },
    ];
    const mapping = suggestTransactionAccountMapping(
      ["Volksbank Depot"],
      fleet,
    );
    expect(mapping["Volksbank Depot"]).toBeUndefined();
    expect(
      workbookAccountNeedsExplicitPick("Volksbank Depot", fleet, mapping),
    ).toBe(true);
    expect(
      workbookAccountNeedsExplicitPick("Volksbank Depot", fleet, {
        "Volksbank Depot": "nb",
      }),
    ).toBe(false);
  });

  it("maps a unique depot number and ignores a weaker broker guess", () => {
    const mapping = suggestTransactionAccountMapping(
      ["Volksbank Depot"],
      [
        {
          id: "nb",
          name: "VR Port NB",
          accountType: "bank_portfolio",
          externalRef: "99990001",
        },
        {
          id: "mb",
          name: "VR Port MB",
          accountType: "bank_portfolio",
          externalRef: "12340042",
        },
      ],
      { depotNumber: "12340042", holder: "Someone Else" },
    );
    expect(mapping["Volksbank Depot"]).toBe("mb");
  });

  it("asks when the depot number matches two accounts", () => {
    const mapping = suggestTransactionAccountMapping(
      ["Volksbank Depot"],
      [
        {
          id: "nb",
          name: "Other Book",
          accountType: "bank_portfolio",
          externalRef: "12340042",
        },
        {
          id: "mb",
          name: "VR Port MB",
          accountType: "bank_portfolio",
          externalRef: "12340042",
        },
      ],
      { depotNumber: "12340042" },
    );
    expect(mapping["Volksbank Depot"]).toBeUndefined();
  });

  it("does not map a depot number that is only a substring of a longer digit run", () => {
    const mapping = suggestTransactionAccountMapping(
      ["Volksbank Depot"],
      [
        {
          id: "longer",
          name: "Depot 123400421",
          accountType: "bank_portfolio",
          externalRef: "99990001",
        },
      ],
      { depotNumber: "12340042" },
    );
    expect(mapping["Volksbank Depot"]).toBeUndefined();
  });

  it("maps a unique holder when the depot number is unknown", () => {
    const mapping = suggestTransactionAccountMapping(
      ["Volksbank Depot"],
      [
        {
          id: "nb",
          name: "VR Port NB",
          accountType: "bank_portfolio",
          ownerLabel: "Nora Beispiel",
        },
        {
          id: "mb",
          name: "VR Port MB",
          accountType: "bank_portfolio",
          ownerLabel: "Max Beispiel",
        },
      ],
      { holder: "max  beispiel" },
    );
    expect(mapping["Volksbank Depot"]).toBe("mb");
  });

  it("does not use an ambiguous holder when several broker names still match", () => {
    const mapping = suggestTransactionAccountMapping(
      ["Volksbank Depot"],
      [
        {
          id: "nb",
          name: "VR Port NB",
          accountType: "bank_portfolio",
          ownerLabel: "Max Beispiel",
        },
        {
          id: "mb",
          name: "VR Port MB",
          accountType: "bank_portfolio",
          ownerLabel: "Max Beispiel",
        },
      ],
      { holder: "Max Beispiel" },
    );
    expect(mapping["Volksbank Depot"]).toBeUndefined();
  });

  it("maps a unique IBAN last 4 before a broker tie", () => {
    const mapping = suggestTransactionAccountMapping(
      ["Volksbank Depot"],
      [
        {
          id: "nb",
          name: "VR Port NB",
          accountType: "bank_portfolio",
          ibanLast4: "1111",
        },
        {
          id: "mb",
          name: "VR Port MB",
          accountType: "bank_portfolio",
          ibanLast4: "0042",
        },
      ],
      { ibanLast4: "0042" },
    );
    expect(mapping["Volksbank Depot"]).toBe("mb");
  });

  it("does not map by a depot last 4 written in the account name", () => {
    const mapping = suggestTransactionAccountMapping(
      ["Volksbank Depot"],
      [
        { id: "nb", name: "VR Port NB", accountType: "bank_portfolio" },
        { id: "mb", name: "VR Port 0042", accountType: "bank_portfolio" },
      ],
      { depotNumber: "12340042" },
    );
    expect(mapping["Volksbank Depot"]).toBeUndefined();
  });

  it("prefers a stronger name match over a generic depot", () => {
    const mapping = suggestTransactionAccountMapping(
      ["Volksbank Depot"],
      [
        { id: "generic", name: "Depot", accountType: "bank_portfolio" },
        { id: "vr", name: "VR Port NB", accountType: "bank_portfolio" },
      ],
    );
    expect(mapping["Volksbank Depot"]).toBe("vr");
  });

  it("validates mapping against workbook keys after account rename", () => {
    const gate = transactionAccountMappingGate(
      true,
      ["VR Port MB"],
      { "Volksbank Depot": "vr1" },
      [{ id: "vr1", name: "VR Port MB", accountType: "bank_portfolio" }],
    );
    expect(gate.ok).toBe(false);
    expect(gate.reason?.key).toBe("linkTransactionGroups");
    expect(gate.reason?.params?.sample).toContain("VR Port MB");

    const workbookGate = transactionAccountMappingGate(
      true,
      ["Volksbank Depot"],
      { "Volksbank Depot": "vr1" },
      [{ id: "vr1", name: "VR Port MB", accountType: "bank_portfolio" }],
    );
    expect(workbookGate.ok).toBe(true);
  });

  it("requires every key mapped to an existing account", () => {
    const allowed = new Set(accounts.map((account) => account.id));
    expect(
      isTransactionAccountMappingComplete(
        [IMPORT_UNASSIGNED_ACCOUNT_KEY, "Brokerage"],
        { Brokerage: "a1" },
        allowed,
      ),
    ).toBe(false);
    expect(
      isTransactionAccountMappingComplete(
        [IMPORT_UNASSIGNED_ACCOUNT_KEY, "Brokerage"],
        { Brokerage: "a1", [IMPORT_UNASSIGNED_ACCOUNT_KEY]: "a2" },
        allowed,
      ),
    ).toBe(true);
  });

  it("resolves account id from mapping before workbook name", () => {
    const accountIdByName = new Map([["VR Port MB", "vr1"]]);
    const id = resolveImportTransactionAccountId(
      { accountName: "Volksbank Depot" },
      { "Volksbank Depot": "vr1" },
      accountIdByName,
    );
    expect(id).toBe("vr1");
  });

  it("lists unresolved workbook keys when mapping is missing", () => {
    const unresolved = listUnresolvedImportTransactionKeys(
      [{ accountName: "Brokerage" }, { accountName: "" }],
      { Brokerage: "a1" },
      new Map([["Brokerage", "a1"]]),
    );
    expect(unresolved).toEqual([IMPORT_UNASSIGNED_ACCOUNT_KEY]);
  });

  it("blocks transaction import without fleet accounts", () => {
    const gate = transactionAccountMappingGate(
      true,
      [transactionAccountKey("Brokerage")],
      {},
      [],
    );
    expect(gate.ok).toBe(false);
    expect(gate.reason?.key).toBe("createAccountFirst");
  });

  it("lists only depots for a Volksbank workbook key", () => {
    const mixed = [
      { id: "cash", name: "Giro", accountType: "bank_cash" },
      { id: "nb", name: "VR Port NB", accountType: "bank_portfolio" },
      { id: "btc", name: "BTC Wallet", accountType: "btc_wallet" },
      { id: "mb", name: "VR Port MB", accountType: "bank_portfolio" },
    ];
    expect(
      accountsForImportTransactionPicker("Volksbank Depot", mixed).map(
        (account) => account.id,
      ),
    ).toEqual(["nb", "mb"]);
  });

  it("keeps the matched account type for a named book", () => {
    expect(
      accountsForImportTransactionPicker("Kraken", accounts).map(
        (account) => account.id,
      ),
    ).toEqual(["a2"]);
  });

  it("rejects mapping a depot workbook onto cash", () => {
    const gate = transactionAccountMappingGate(
      true,
      ["Volksbank Depot"],
      { "Volksbank Depot": "giro" },
      [
        { id: "giro", name: "Giro", accountType: "bank_cash" },
        { id: "nb", name: "VR Port NB", accountType: "bank_portfolio" },
      ],
    );
    expect(gate.ok).toBe(false);
    expect(gate.reason?.key).toBe("linkTransactionGroups");
  });

  describe("stated depot number: full-number match only (MG + OG household)", () => {
    // Synthetic household: two members, one VR depot each, one shared Giro.
    const MG_DEPOT = "70010011";
    const OG_DEPOT = "70020022";
    const SHARED_GIRO_LAST4 = "0099";
    const mgDepot = {
      id: "mg",
      name: "MG · VR Depot",
      accountType: "bank_portfolio",
      ownerLabel: "Mia Gruen",
      ibanLast4: SHARED_GIRO_LAST4,
      externalRef: MG_DEPOT,
    };
    const ogDepot = {
      id: "og",
      name: "OG · VR Depot",
      accountType: "bank_portfolio",
      ownerLabel: "Ole Gruen",
      externalRef: OG_DEPOT,
    };
    const mgFile = {
      depotNumber: MG_DEPOT,
      holder: "Mia Gruen",
      ibanLast4: SHARED_GIRO_LAST4,
    };
    const ogFile = {
      depotNumber: OG_DEPOT,
      holder: "Ole Gruen",
      ibanLast4: SHARED_GIRO_LAST4,
    };
    const KEY = "Volksbank Depot";

    it("routes the OG file only to the OG depot and the MG file only to the MG depot", () => {
      const fleet = [mgDepot, ogDepot];
      expect(suggestTransactionAccountMapping([KEY], fleet, ogFile)).toEqual({
        [KEY]: "og",
      });
      expect(suggestTransactionAccountMapping([KEY], fleet, mgFile)).toEqual({
        [KEY]: "mg",
      });
    });

    it("unknown number: the shared Giro IBAN last 4 does not pull the OG file into the MG depot", () => {
      const fleet = [mgDepot, { ...ogDepot, externalRef: undefined }];
      const mapping = suggestTransactionAccountMapping([KEY], fleet, {
        depotNumber: OG_DEPOT,
        ibanLast4: SHARED_GIRO_LAST4,
      });
      expect(mapping[KEY]).toBeUndefined();
      expect(() =>
        assertImportTransactionGroupsMapped(
          [{ accountName: KEY }],
          mapping,
          new Map(fleet.map((account) => [account.name, account.id])),
        ),
      ).toThrow(ImportUnmappedTransactionGroupsError);
    });

    it("unknown number: a matching holder does not map", () => {
      const fleet = [{ ...mgDepot, externalRef: undefined }, ogDepot];
      const mapping = suggestTransactionAccountMapping([KEY], fleet, {
        depotNumber: "70030033",
        holder: "Mia Gruen",
      });
      expect(mapping[KEY]).toBeUndefined();
    });

    it("unknown number: a depot last 4 in another depot's name does not map", () => {
      const fleet = [
        { ...mgDepot, externalRef: undefined, name: "MG · VR Depot 0022" },
        { ...ogDepot, externalRef: undefined },
      ];
      const mapping = suggestTransactionAccountMapping([KEY], fleet, ogFile);
      expect(mapping[KEY]).toBeUndefined();
    });

    it("unknown number: the broker-name hint and the single-depot guess do not map", () => {
      const vrNamed = [
        { id: "mg", name: "VR Port MG", accountType: "bank_portfolio" },
        { id: "og", name: "OG Depot", accountType: "bank_portfolio" },
      ];
      expect(
        suggestTransactionAccountMapping([KEY], vrNamed, {
          depotNumber: OG_DEPOT,
        })[KEY],
      ).toBeUndefined();
      expect(
        suggestTransactionAccountMapping([KEY], [mgDepot], ogFile)[KEY],
      ).toBeUndefined();
    });

    it("a fleet depot named like the workbook key does not beat the stated number", () => {
      const fleet = [{ ...mgDepot, name: KEY }, ogDepot];
      expect(suggestTransactionAccountMapping([KEY], fleet, ogFile)).toEqual({
        [KEY]: "og",
      });
      const unknown = suggestTransactionAccountMapping(
        [KEY],
        [
          { ...mgDepot, name: KEY },
          { ...ogDepot, externalRef: undefined },
        ],
        ogFile,
      );
      expect(unknown[KEY]).toBeUndefined();
    });

    it("ambiguous number: two depots with the OG number leave the group unmapped and saving blocked", () => {
      const fleet = [
        mgDepot,
        ogDepot,
        { ...ogDepot, id: "og2", name: "OG Alt" },
      ];
      const mapping = suggestTransactionAccountMapping([KEY], fleet, ogFile);
      expect(mapping).toEqual({});
      expect(() =>
        assertImportTransactionGroupsMapped(
          [{ accountName: KEY }],
          mapping,
          new Map(fleet.map((account) => [account.name, account.id])),
        ),
      ).toThrow(ImportUnmappedTransactionGroupsError);
      expect(
        transactionAccountMappingGate(true, [KEY], mapping, fleet).ok,
      ).toBe(false);
      expect(
        transactionAccountMappingGate(true, [KEY], { [KEY]: "og" }, fleet).ok,
      ).toBe(true);
    });

    it("several workbook keys: every key follows the stated number, never the broker hint", () => {
      const vrMg = {
        id: "mg",
        name: "VR Port MG",
        accountType: "bank_portfolio",
      };
      const og = { id: "og", name: "OG Depot", accountType: "bank_portfolio" };
      const keys = [IMPORT_UNASSIGNED_ACCOUNT_KEY, KEY];
      expect(
        suggestTransactionAccountMapping(
          keys,
          [vrMg, { ...og, externalRef: OG_DEPOT }],
          ogFile,
        ),
      ).toEqual({
        [IMPORT_UNASSIGNED_ACCOUNT_KEY]: "og",
        [KEY]: "og",
      });
      expect(
        suggestTransactionAccountMapping(keys, [vrMg, og], ogFile),
      ).toEqual({});
    });

    it("no depot number in the file: holder and IBAN last 4 still map (unchanged)", () => {
      const fleet = [
        { ...mgDepot, externalRef: undefined, ibanLast4: "1111" },
        { ...ogDepot, externalRef: undefined, ibanLast4: "2222" },
      ];
      expect(
        suggestTransactionAccountMapping([KEY], fleet, { holder: "Ole Gruen" })[
          KEY
        ],
      ).toBe("og");
      expect(
        suggestTransactionAccountMapping([KEY], fleet, { ibanLast4: "1111" })[
          KEY
        ],
      ).toBe("mg");
    });
  });

  it("blocks depot import when only cash accounts exist", () => {
    const gate = transactionAccountMappingGate(true, ["Volksbank Depot"], {}, [
      { id: "giro", name: "Giro", accountType: "bank_cash" },
    ]);
    expect(gate.ok).toBe(false);
    expect(gate.reason?.key).toBe("createAccountFirst");
  });
});
