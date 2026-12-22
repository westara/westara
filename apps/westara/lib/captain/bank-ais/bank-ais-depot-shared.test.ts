import { describe, expect, it } from "vitest";

import {
  BANK_AIS_DEPOT_HOLDING_NOTE,
  bankAisDepotCousinGroupKey,
  bankAisDepotHoldingToDraft,
  bankAisDepotHoldingToLogbookDraft,
  bankAisDepotHolenLastError,
  bankAisDepotHolenTapeKind,
  bankAisDepotIdentityKeys,
  bankAisDepotMayFillMissingLots,
  bankAisDepotRelatedImportHashes,
  bankAisDepotSnapshotFillsMissingBook,
  bankAisDepotSnapshotIdsReplacedByImport,
  bankAisDepotStoredHashSetHasCousin,
  bankAisDepotTapeDisplayNote,
  bankAisDepotTapeFromConnections,
  bankAisDepotTapeIsIncompleteHistory,
  bankAisDepotTapeNoteModel,
  bankAisDepotTransactionToLogbookDraft,
  bankAisIsDepotTapeLastError,
  captainTickerFromIdentityRefs,
  formatBankAisDepotTapeNote,
  generateBankAisDepotImportHash,
  isBankAisDepotHoldingSnapshotHash,
  isBankAisDepotHoldingSnapshotNote,
  mergeBankAisDepotTapeKind,
  parseBankAisDepotImportHash,
  parseBankAisDepotTapeLastError,
  resolveBankAisDepotSymbol,
} from "@/lib/captain/bank-ais/bank-ais-depot-shared";

describe("resolveBankAisDepotSymbol", () => {
  it("prefers a catalogued WKN ticker over ISIN", () => {
    expect(
      resolveBankAisDepotSymbol({
        isin: "US0231351067",
        wkn: "906866",
        name: "Amazon",
      }),
    ).toBe("AMZN");
  });

  it("never writes ISIN as ticker; last-resort unknown WKN stays provisional", () => {
    expect(
      resolveBankAisDepotSymbol({
        isin: "US0378331005",
        name: "Unknown name",
      }),
    ).toBeNull();
    expect(resolveBankAisDepotSymbol({ wkn: "A1B2C3" })).toBe("A1B2C3");
  });

  it("maps Qualcomm WKN/ISIN to QCOM instead of 883121", () => {
    expect(
      resolveBankAisDepotSymbol({
        symbol: "883121",
        wkn: "883121",
        isin: "US7475251036",
        name: "QUALCOMM INC.",
      }),
    ).toBe("QCOM");
  });

  it("reuses an existing captain nickname over a catalog ticker", () => {
    expect(
      captainTickerFromIdentityRefs(
        {
          wkn: "883121",
          isin: "US7475251036",
          name: "QUALCOMM INC.",
        },
        [{ symbol: "QUAL", isin: "US7475251036", wkn: "883121" }],
      ),
    ).toBe("QUAL");
  });

  it("joins a catalogued QCOM row even when WKN/ISIN were never stored", () => {
    expect(
      captainTickerFromIdentityRefs({ wkn: "883121", isin: "US7475251036" }, [
        { symbol: "QCOM", wkn: null, isin: null },
      ]),
    ).toBe("QCOM");
  });

  it("reuses a leftover WKN instrument instead of inventing QCOM beside it", () => {
    expect(
      captainTickerFromIdentityRefs({ wkn: "883121", isin: "US7475251036" }, [
        { symbol: "883121", wkn: "883121", isin: "US7475251036" },
      ]),
    ).toBe("883121");
  });

  it("prefers QCOM over a leftover WKN instrument", () => {
    expect(
      captainTickerFromIdentityRefs({ wkn: "883121", isin: "US7475251036" }, [
        { symbol: "883121", wkn: "883121", isin: null },
        { symbol: "QCOM", wkn: null, isin: "US7475251036" },
      ]),
    ).toBe("QCOM");
  });

  it("returns null when nothing identifies the security", () => {
    expect(
      resolveBankAisDepotSymbol({ name: "Some long fund name" }),
    ).toBeNull();
  });

  it("maps YPF WKN 886738 to YPF instead of inventing a WKN book", () => {
    expect(
      resolveBankAisDepotSymbol({
        symbol: "886738",
        wkn: "886738",
        name: "YPF D AP 10 SP.ADR 10",
      }),
    ).toBe("YPF");
  });

  it("joins an existing YPF nickname from the bank name when WKN was never stored", () => {
    expect(
      captainTickerFromIdentityRefs(
        {
          wkn: "886738",
          name: "YPF D AP 10 SP.ADR 10",
        },
        [{ symbol: "YPF", name: "YPF", wkn: null, isin: "US9842451000" }],
      ),
    ).toBe("YPF");
  });

  it("collects ticker, ISIN, and WKN as the same position identity", () => {
    expect(
      bankAisDepotIdentityKeys({
        symbol: "AMZN",
        isin: "US0231351067",
        wkn: "906866",
      }),
    ).toEqual(["AMZN", "US0231351067", "906866"]);
    expect(bankAisDepotIdentityKeys({ symbol: "QCOM" })).toEqual([
      "QCOM",
      "US7475251036",
      "883121",
    ]);
  });
});

describe("bankAisDepotTransactionToLogbookDraft", () => {
  it("maps a purchase onto a Logbook buy with a depot hash", () => {
    const draft = bankAisDepotTransactionToLogbookDraft(
      {
        externalId: "88",
        bookedOn: "2026-08-01",
        transactionType: "buy",
        quantity: "10",
        amount: "-1850.5",
        price: "185.05",
        currency: "EUR",
        isin: "US0231351067",
        wkn: "906866",
        name: "Amazon",
        description: "Kauf",
      },
      { provider: "finapi", accountRef: "441" },
    );
    expect(draft).toMatchObject({
      symbol: "AMZN",
      transactionType: "buy",
      quantity: 10,
      amount: 1850.5,
      importHash: generateBankAisDepotImportHash("finapi", "88", "441"),
    });
    expect(draft?.importHash).toContain(":sec:");
  });

  it("treats accountRef encodings as cousins of the same vendor booking", () => {
    const live = generateBankAisDepotImportHash("finapi", "88", "441");
    const pa = generateBankAisDepotImportHash("finapi", "88", "PA:441");
    const pos = generateBankAisDepotImportHash("finapi", "pos:9", "441");
    const posPa = generateBankAisDepotImportHash("finapi", "pos:9", "PA:441");
    expect(parseBankAisDepotImportHash(live)).toEqual({
      provider: "finapi",
      accountRef: "441",
      vendorTxId: "88",
    });
    expect(parseBankAisDepotImportHash(pos)).toEqual({
      provider: "finapi",
      accountRef: "441",
      vendorTxId: "pos:9",
    });
    expect(bankAisDepotCousinGroupKey(live)).toBe("finapi:sec:88");
    expect(bankAisDepotCousinGroupKey(pa)).toBe("finapi:sec:88");
    expect(bankAisDepotCousinGroupKey(pos)).toBe("finapi:sec:pos:9");
    expect(bankAisDepotCousinGroupKey(posPa)).toBe("finapi:sec:pos:9");
    expect(bankAisDepotRelatedImportHashes(pa)).toEqual(
      expect.arrayContaining([
        pa,
        generateBankAisDepotImportHash("finapi", "88", "441"),
      ]),
    );
    expect(bankAisDepotStoredHashSetHasCousin(pa, [live])).toBe(true);
    expect(bankAisDepotStoredHashSetHasCousin(posPa, [live])).toBe(false);
    expect(
      bankAisDepotStoredHashSetHasCousin(
        generateBankAisDepotImportHash("finapi", "88", "PA:441"),
        [generateBankAisDepotImportHash("finapi", "88", "PA:442")],
      ),
    ).toBe(false);
    expect(
      bankAisDepotStoredHashSetHasCousin(
        generateBankAisDepotImportHash("finapi", "88", "3000001"),
        [generateBankAisDepotImportHash("finapi", "88", "3000010")],
      ),
    ).toBe(false);
  });

  it("skips rows without a symbol or quantity", () => {
    expect(
      bankAisDepotTransactionToLogbookDraft(
        {
          externalId: "1",
          bookedOn: "2026-08-01",
          transactionType: "buy",
          quantity: "0",
          amount: "10",
          price: null,
          currency: "EUR",
          isin: null,
          wkn: null,
          name: "Mystery",
          description: null,
        },
        { provider: "finapi", accountRef: "1" },
      ),
    ).toBeNull();
  });
});

describe("bankAisDepotHoldingToDraft", () => {
  it("maps a position snapshot for identity only", () => {
    expect(
      bankAisDepotHoldingToDraft({
        externalId: "9",
        symbol: null,
        isin: "US0231351067",
        wkn: "906866",
        name: "Amazon",
        quantity: "4",
        price: "150",
        marketValue: "720",
        currency: "EUR",
        asOf: "2026-08-14",
      }),
    ).toMatchObject({
      symbol: "AMZN",
      quantity: 4,
      avgCost: 150,
    });
  });
});

describe("bankAisDepotHoldingToLogbookDraft", () => {
  it("books an opening Kauf from a vendor position", () => {
    const draft = bankAisDepotHoldingToLogbookDraft(
      {
        externalId: "9",
        symbol: "CLSK",
        isin: "US18452B2097",
        wkn: "A2PWWQ",
        name: "CLEANSPARK",
        quantity: "1000",
        price: "12.3456",
        marketValue: "10960",
        currency: "EUR",
        asOf: "2026-08-21",
      },
      { provider: "finapi", accountRef: "3000001" },
    );
    expect(draft).toMatchObject({
      symbol: "CLSK",
      transactionType: "buy",
      quantity: 1000,
      notes: BANK_AIS_DEPOT_HOLDING_NOTE,
    });
    expect(draft?.importHash).toBe(
      generateBankAisDepotImportHash("finapi", "pos:9", "3000001"),
    );
  });

  it("fills only instruments not already on the depot", () => {
    const clsk = bankAisDepotHoldingToLogbookDraft(
      {
        externalId: "1",
        symbol: "CLSK",
        isin: null,
        wkn: null,
        name: "CLEANSPARK",
        quantity: "1000",
        price: "11",
        marketValue: "11000",
        currency: "EUR",
        asOf: "2026-08-21",
      },
      { provider: "finapi", accountRef: "1" },
    );
    const qcom = bankAisDepotHoldingToLogbookDraft(
      {
        externalId: "2",
        symbol: "QCOM",
        isin: null,
        wkn: null,
        name: "QUALCOMM",
        quantity: "80",
        price: "136",
        marketValue: "10924",
        currency: "EUR",
        asOf: "2026-08-17",
      },
      { provider: "finapi", accountRef: "1" },
    );
    expect(clsk && qcom).toBeTruthy();
    if (!clsk || !qcom) return;
    expect(
      bankAisDepotSnapshotFillsMissingBook({
        snapshots: [clsk, qcom],
        booked: [{ symbol: "QCOM" }],
      }).map((row) => row.symbol),
    ).toEqual(["CLSK"]);
  });

  it("only fills missing lots when the adapter opts in", () => {
    expect(
      bankAisDepotMayFillMissingLots({ holdingsFillMissingLots: true }),
    ).toBe(true);
    expect(bankAisDepotMayFillMissingLots({})).toBe(false);
  });

  it("drops snapshot lots that a CSV import is about to replace", () => {
    expect(
      bankAisDepotSnapshotIdsReplacedByImport({
        snapshots: [
          { id: "snap-clsk", accountId: "depot-a", symbol: "CLSK" },
          { id: "snap-sofi", accountId: "depot-a", symbol: "SOFI" },
          { id: "snap-other", accountId: "depot-b", symbol: "CLSK" },
        ],
        incoming: [
          { accountId: "depot-a", symbol: "CLSK", isin: null, wkn: null },
        ],
      }),
    ).toEqual(["snap-clsk"]);
  });
});

describe("bankAisDepotHolenLastError", () => {
  it("surfaces unmapped trades even when the bank also sent positions", () => {
    expect(
      bankAisDepotHolenLastError({
        rebuildFailed: false,
        unmapped: 3,
        mappedTxCount: 0,
        vendorHoldingCount: 2,
      }),
    ).toBe("bankais.depot.tape:unmapped");
  });

  it("stays quiet when mapped trades landed", () => {
    expect(
      bankAisDepotHolenLastError({
        rebuildFailed: false,
        unmapped: 1,
        mappedTxCount: 4,
        vendorHoldingCount: 3,
      }),
    ).toBeNull();
  });

  it("keeps positions_filled when snapshots land beside booked trades", () => {
    expect(
      bankAisDepotHolenTapeKind({
        rebuildFailed: false,
        unmapped: 0,
        mappedTxCount: 4,
        snapshotFilled: 2,
        vendorHoldingCount: 6,
      }),
    ).toBe("positions_filled");
  });

  it("prefers unmapped over positions when nothing mapped", () => {
    expect(
      bankAisDepotHolenTapeKind({
        rebuildFailed: false,
        unmapped: 3,
        mappedTxCount: 0,
        snapshotFilled: 2,
        vendorHoldingCount: 2,
      }),
    ).toBe("unmapped");
  });

  it("notes incomplete booked history when only position snapshots filled", () => {
    expect(
      bankAisDepotHolenLastError({
        rebuildFailed: false,
        unmapped: 0,
        mappedTxCount: 0,
        snapshotFilled: 2,
        vendorHoldingCount: 4,
      }),
    ).toBe("bankais.depot.tape:positions_filled");
  });

  it("surfaces an empty vendor payload so Holen is not false-green", () => {
    expect(
      bankAisDepotHolenLastError({
        rebuildFailed: false,
        unmapped: 0,
        mappedTxCount: 0,
        vendorRowCount: 0,
        vendorHoldingCount: 0,
      }),
    ).toBe("bankais.depot.tape:empty");
  });

  it("does not invent lots when the bank shows positions but no bookings", () => {
    expect(
      bankAisDepotHolenLastError({
        rebuildFailed: false,
        unmapped: 0,
        mappedTxCount: 0,
        vendorRowCount: 2,
        vendorHoldingCount: 2,
      }),
    ).toBe("bankais.depot.tape:positions_only");
    expect(
      bankAisDepotHolenTapeKind({
        rebuildFailed: false,
        unmapped: 0,
        mappedTxCount: 0,
        vendorHoldingCount: 2,
      }),
    ).toBe("positions_only");
    expect(
      bankAisDepotHolenLastError({
        rebuildFailed: false,
        unmapped: 0,
        mappedTxCount: 0,
        vendorHoldingCount: 2,
        vendorMiss: true,
      }),
    ).toBe("bankais.depot.tape:positions_only_miss");
  });

  it("does not treat a tape note as a consent failure", () => {
    const stored =
      "The bank shows open depot positions but sent no securities bookings. File import stays available";
    expect(parseBankAisDepotTapeLastError(stored)).toBe("positions_only");
    expect(bankAisIsDepotTapeLastError(stored)).toBe(true);
    expect(bankAisDepotTapeDisplayNote(stored, "de")).toMatch(
      /keine Depotumsätze/,
    );
    expect(
      bankAisDepotTapeDisplayNote("bankais.depot.tape:positions_only", "en"),
    ).toBe(
      "This bank shows holdings but sent no trades. CSV stays available for this depot",
    );
    expect(
      bankAisDepotTapeDisplayNote("bankais.depot.tape:empty", "en"),
    ).not.toMatch(/Depotbestand|Depotumsätze|Holen/);
    expect(
      parseBankAisDepotTapeLastError(
        "This bank shows Depotbestand but sent no Depotumsätze. CSV stays available for this depot",
      ),
    ).toBe("positions_only");
    expect(
      bankAisDepotTapeDisplayNote("bankais.depot.tape:positions_only", "de"),
    ).toMatch(/Diese Bank/);
    expect(bankAisIsDepotTapeLastError("Consent expired — reconnect")).toBe(
      false,
    );
    expect(
      parseBankAisDepotTapeLastError(
        "bankais.depot.tape:empty|bankais.scope_absent:card:2026-09-22",
      ),
    ).toBe("empty");
  });

  it("treats a positions-only tape as incomplete history, not a failed link", () => {
    expect(bankAisDepotTapeIsIncompleteHistory("positions_only")).toBe(true);
    expect(bankAisDepotTapeIsIncompleteHistory("positions_filled")).toBe(true);
    expect(bankAisDepotTapeIsIncompleteHistory("empty")).toBe(true);
    expect(bankAisDepotTapeIsIncompleteHistory("rebuild_failed")).toBe(false);
    expect(
      bankAisDepotTapeFromConnections([
        { remoteKind: "checking", lastError: null },
        {
          remoteKind: "depot",
          lastError: "bankais.depot.tape:positions_filled",
        },
      ]),
    ).toBe("positions_filled");
    expect(mergeBankAisDepotTapeKind(null, "positions_only")).toBe(
      "positions_only",
    );
    expect(mergeBankAisDepotTapeKind("unmapped", "positions_only")).toBe(
      "positions_only",
    );
  });

  it("names only the AIS depots whose tape is incomplete", () => {
    const model = bankAisDepotTapeNoteModel([
      {
        remoteKind: "depot",
        status: "linked",
        lastError: "bankais.depot.tape:positions_filled",
        institutionName: "VR Bank",
        remoteDisplayName: "Depot",
      },
      {
        remoteKind: "depot",
        status: "linked",
        lastError: null,
        institutionName: "Comdirect",
        remoteDisplayName: "Wertpapierdepot",
      },
      {
        remoteKind: "checking",
        status: "linked",
        lastError: null,
        institutionName: "VR Bank",
        remoteDisplayName: "Girokonto",
      },
    ]);
    expect(model).toEqual({
      kind: "positions_filled",
      hosts: ["VR Bank · Depot"],
      otherDepotsOk: true,
    });
    expect(model).not.toBeNull();
    if (!model) return;
    expect(
      formatBankAisDepotTapeNote(model, {
        filledOne: "{hosts}: holdings — no trades from this bank",
        filledMany: "{hosts}: holdings — no trades from these banks",
        onlyOne: "{hosts}: positions only",
        onlyMany: "{hosts}: positions only",
        emptyOne: "{hosts}: empty",
        emptyMany: "{hosts}: empty",
        othersOk: "Other connected depots are unchanged",
        hostsMore: "+{count} more",
        hostFallback: "Connected depot",
      }),
    ).toBe(
      "VR Bank · Depot: holdings — no trades from this bank · Other connected depots are unchanged",
    );
  });

  it("does not claim every bank when several AIS depots lack trades", () => {
    const model = bankAisDepotTapeNoteModel([
      {
        remoteKind: "depot",
        status: "linked",
        lastError: "bankais.depot.tape:positions_only",
        institutionName: "VR Bank",
        remoteDisplayName: "Depot MB",
      },
      {
        remoteKind: "depot",
        status: "linked",
        lastError: "bankais.depot.tape:empty",
        institutionName: "Comdirect",
        remoteDisplayName: "Depot",
      },
    ]);
    expect(model?.hosts).toEqual(["VR Bank · Depot MB", "Comdirect · Depot"]);
    expect(model?.otherDepotsOk).toBe(false);
  });

  it("recognizes leftover snapshot rows for purge", () => {
    expect(isBankAisDepotHoldingSnapshotNote(BANK_AIS_DEPOT_HOLDING_NOTE)).toBe(
      true,
    );
    expect(isBankAisDepotHoldingSnapshotNote("CSV import")).toBe(false);
    expect(
      isBankAisDepotHoldingSnapshotHash(
        generateBankAisDepotImportHash("finapi", "pos:9", "441"),
      ),
    ).toBe(true);
    expect(
      isBankAisDepotHoldingSnapshotHash(
        generateBankAisDepotImportHash("finapi", "88", "441"),
      ),
    ).toBe(false);
  });
});
