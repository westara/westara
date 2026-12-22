import { describe, expect, it } from "vitest";
import type {
  ImportRowManifestEntry,
  ParsedTransaction,
} from "@/lib/captain/core/types";
import {
  applyInstrumentMapping,
  defaultInstrumentMappingFromProposals,
  displayTickerForManifestEntry,
  focusInstrumentMapProposals,
  groupImportTransactionsByIdentity,
  type ImportInstrumentMapProposal,
  instrumentIdentityKey,
  proposeInstrumentMapping,
  remapParsedTransactionsWithRefs,
  stampInstrumentIdsFromFields,
  transactionInstrumentMappingGate,
} from "@/lib/captain/import/import-instrument-map-shared";
import { buildImportHashFields } from "@/lib/captain/import/import-parser-shared";

const SAP_TX = {
  symbol: "DE0007164600",
  name: "SAP SE",
  isin: "DE0007164600",
  wkn: "716460",
  accountName: "VR Port",
  transactionType: "buy" as const,
  quantity: 10,
  price: 100,
  amount: 1000,
  currency: "EUR",
  fxRate: 1,
  amountEur: 1000,
  transactionDate: "2024-01-15",
  importHash: "h1",
  row: 2,
} satisfies ParsedTransaction;

describe("instrumentIdentityKey", () => {
  it("prefers ISIN over WKN and symbol", () => {
    expect(
      instrumentIdentityKey({
        isin: "DE0007164600",
        wkn: "716460",
        symbol: "SAP",
      }),
    ).toBe("isin:DE0007164600");
  });

  it("uses WKN when ISIN missing", () => {
    expect(instrumentIdentityKey({ wkn: "716460", symbol: "SAP" })).toBe(
      "wkn:716460",
    );
  });
});

describe("proposeInstrumentMapping", () => {
  it("keeps bank symbol and remaps to existing instrument ticker", () => {
    const proposals = proposeInstrumentMapping(
      [SAP_TX],
      [
        {
          symbol: "SAP",
          name: "SAP SE",
          accountName: "VR Port",
          isin: "DE0007164600",
          wkn: "716460",
        },
      ],
    );
    expect(proposals).toHaveLength(1);
    expect(proposals[0]?.bankSymbol).toBe("DE0007164600");
    expect(proposals[0]?.proposedTicker).toBe("SAP");
    expect(proposals[0]?.remapped).toBe(true);
    expect(proposals[0]?.matchKind).toBe("existing");
  });

  it("flags provisional bank ID when no match and no catalog", () => {
    const proposals = proposeInstrumentMapping([SAP_TX], []);
    expect(proposals[0]?.bankSymbol).toBe("DE0007164600");
    expect(proposals[0]?.proposedTicker).toBe("DE0007164600");
    expect(proposals[0]?.matchKind).toBe("provisional_id");
  });

  it("proposes catalogued captain ticker for known WKN when holdings empty", () => {
    const proposals = proposeInstrumentMapping(
      [
        {
          ...SAP_TX,
          symbol: "722713",
          isin: undefined,
          wkn: "722713",
          name: "STRATEGY INC",
        },
      ],
      [],
    );
    expect(proposals[0]?.bankSymbol).toBe("722713");
    expect(proposals[0]?.proposedTicker).toBe("MSTR");
    expect(proposals[0]?.remapped).toBe(true);
    expect(proposals[0]?.matchKind).toBe("existing");
    expect(proposals[0]?.remapSource).toBe("wkn_catalog");
    expect(proposals[0]?.identityKey).toBe("isin:US5949724083");
    // No pinned listing for MSTR — Price listing seed stays null on map UI.
    expect(proposals[0]?.proposedPricingTicker).toBeNull();
  });

  it("keeps a workbook nickname when the WKN row is first", () => {
    const wknFirst = {
      ...SAP_TX,
      symbol: "883121",
      isin: undefined,
      wkn: "883121",
      name: "QUALCOMM INC.",
    };
    const nickname = {
      ...SAP_TX,
      symbol: "QUAL",
      isin: "US7475251036",
      wkn: "883121",
      name: "Qualcomm",
      row: 3,
    };
    const groups = groupImportTransactionsByIdentity([wknFirst, nickname]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.bankSymbol).toBe("QUAL");

    const proposals = proposeInstrumentMapping([wknFirst, nickname], []);
    expect(proposals[0]?.bankSymbol).toBe("QUAL");
    expect(proposals[0]?.proposedTicker).toBe("QUAL");

    const mapping = defaultInstrumentMappingFromProposals(proposals);
    const applied = applyInstrumentMapping([wknFirst, nickname], mapping);
    expect(applied.map((row) => row.symbol)).toEqual(["QUAL", "QUAL"]);
  });

  it("surfaces catalogued Price listing seed for Topicus WKN", () => {
    const proposals = proposeInstrumentMapping(
      [
        {
          ...SAP_TX,
          symbol: "A2QGR3",
          isin: undefined,
          wkn: "A2QGR3",
          name: "TOPICUS.COM",
        },
      ],
      [],
    );
    expect(proposals[0]?.proposedTicker).toBe("TOI");
    expect(proposals[0]?.proposedPricingTicker).toBe("60D.F");
  });

  it("still shows bank ID after consumer would have remapped symbols", () => {
    // Callers must propose from raw bank rows, not post-remap txs.
    const alreadyRemapped = { ...SAP_TX, symbol: "SAP" };
    const proposals = proposeInstrumentMapping(
      [alreadyRemapped],
      [
        {
          symbol: "SAP",
          name: "SAP SE",
          accountName: "VR Port",
          isin: "DE0007164600",
          wkn: "716460",
        },
      ],
    );
    // If someone proposes post-remap, bankSymbol collapses to SAP (documented pitfall).
    expect(proposals[0]?.bankSymbol).toBe("SAP");
  });
});

describe("applyInstrumentMapping", () => {
  it("rewrites symbol and import hash", () => {
    const key = instrumentIdentityKey(SAP_TX);
    const [out] = applyInstrumentMapping([SAP_TX], { [key]: "SAP" });
    expect(out?.symbol).toBe("SAP");
    expect(out?.importHash).not.toBe(SAP_TX.importHash);
    expect(out?.symbolInferredFrom).toBe("DE0007164600");
  });
});

describe("remapParsedTransactionsWithRefs", () => {
  it("bulk-remaps via WKN", () => {
    const txs = remapParsedTransactionsWithRefs(
      [
        {
          ...SAP_TX,
          symbol: "716460",
          isin: undefined,
          wkn: "716460",
        },
      ],
      [
        {
          symbol: "SAP",
          name: "SAP",
          accountName: "",
          wkn: "716460",
          isin: "DE0007164600",
        },
      ],
    );
    expect(txs[0]?.symbol).toBe("SAP");
  });

  it("applies WKN catalog even when holdings refs are empty", () => {
    const txs = remapParsedTransactionsWithRefs(
      [
        {
          ...SAP_TX,
          symbol: "722713",
          isin: undefined,
          wkn: "722713",
          name: "STRATEGY INC",
        },
      ],
      [],
    );
    expect(txs[0]?.symbol).toBe("MSTR");
    expect(txs[0]?.wkn).toBe("722713");
  });
});

describe("transactionInstrumentMappingGate", () => {
  it("blocks ambiguous without pick", () => {
    const proposals = [
      {
        identityKey: "isin:XX",
        bankSymbol: "XX",
        name: "Ambiguous Co",
        isin: null,
        wkn: null,
        proposedTicker: "XX",
        proposedPricingTicker: null,
        matchKind: "ambiguous" as const,
        candidates: ["A", "B"],
        tradeCount: 2,
        remapped: false,
      },
    ];
    const blocked = transactionInstrumentMappingGate(true, proposals, {});
    expect(blocked.ok).toBe(false);
    expect(blocked.reason?.key).toBe("resolveAmbiguousInstruments");

    const ok = transactionInstrumentMappingGate(true, proposals, {
      "isin:XX": "A",
    });
    expect(ok.ok).toBe(true);
  });

  it("ignores an ambiguous ticker that will not be booked", () => {
    const proposals = [
      {
        identityKey: "isin:XX",
        bankSymbol: "XX",
        name: "Hidden",
        isin: null,
        wkn: null,
        proposedTicker: "XX",
        proposedPricingTicker: null,
        matchKind: "ambiguous" as const,
        candidates: ["A", "B"],
        tradeCount: 1,
        remapped: false,
      },
      {
        identityKey: "isin:YY",
        bankSymbol: "YY",
        name: "New",
        isin: null,
        wkn: null,
        proposedTicker: "YY",
        proposedPricingTicker: null,
        matchKind: "new" as const,
        candidates: [],
        tradeCount: 1,
        remapped: false,
      },
    ];
    const entries: ImportRowManifestEntry[] = [
      {
        sheet: "transactions",
        row: 2,
        status: "skipped",
        flags: [],
        summary: "duplicate",
        identityKey: "isin:XX",
        willImport: false,
        duplicateOnAccountIds: ["depot-1"],
      },
      {
        sheet: "transactions",
        row: 3,
        status: "clean",
        flags: [],
        summary: "new",
        identityKey: "isin:YY",
        willImport: true,
      },
    ];
    const focus = focusInstrumentMapProposals({
      proposals,
      entries,
      accountId: "depot-1",
    });
    expect(focus.decide.map((row) => row.identityKey)).toEqual(["isin:YY"]);
    expect(
      transactionInstrumentMappingGate(
        true,
        proposals,
        {},
        {
          entries,
          accountId: "depot-1",
        },
      ).ok,
    ).toBe(true);
  });
});

describe("groupImportTransactionsByIdentity", () => {
  it("groups multiple trades for same ISIN", () => {
    const groups = groupImportTransactionsByIdentity([
      SAP_TX,
      { ...SAP_TX, row: 3, importHash: "h2" },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.tradeCount).toBe(2);
  });
});

describe("defaultInstrumentMappingFromProposals", () => {
  it("skips ambiguous keys", () => {
    const mapping = defaultInstrumentMappingFromProposals([
      {
        identityKey: "isin:A",
        bankSymbol: "A",
        name: null,
        isin: null,
        wkn: null,
        proposedTicker: "SAP",
        proposedPricingTicker: null,
        matchKind: "existing",
        candidates: [],
        tradeCount: 1,
        remapped: true,
      },
      {
        identityKey: "isin:B",
        bankSymbol: "B",
        name: null,
        isin: null,
        wkn: null,
        proposedTicker: "B",
        proposedPricingTicker: null,
        matchKind: "ambiguous",
        candidates: ["X", "Y"],
        tradeCount: 1,
        remapped: false,
      },
    ]);
    expect(mapping).toEqual({ "isin:A": "SAP" });
  });
});

describe("displayTickerForManifestEntry", () => {
  it("overlays captain mapping by identity key", () => {
    expect(
      displayTickerForManifestEntry(
        {
          ticker: "DE0007164600",
          identityKey: "isin:DE0007164600",
          isin: "DE0007164600",
        },
        { "isin:DE0007164600": "SAP" },
      ),
    ).toBe("SAP");
  });
});

describe("identity stability after remap (symbol-only ISIN)", () => {
  const refs = [
    {
      symbol: "SAP",
      name: "SAP SE",
      accountName: "",
      isin: "DE0007164600",
      wkn: "716460",
    },
  ];

  /** Bank put ISIN only in Symbol — no dedicated isin field (generic CSV). */
  const symbolOnlyIsin = {
    ...SAP_TX,
    isin: undefined,
    wkn: undefined,
  } as ParsedTransaction;

  it("replaces a placeholder ISIN with the catalog ISIN for that WKN", () => {
    expect(
      stampInstrumentIdsFromFields({
        symbol: "DN3",
        isin: "XXXMETA0DNH7",
        wkn: "A0DNH7",
      }),
    ).toEqual({
      isin: "JP3481200008",
      wkn: "A0DNH7",
    });
  });

  it("stamps reverse-catalog WKN/ISIN onto a captain ticker", () => {
    expect(
      stampInstrumentIdsFromFields({
        symbol: "QCOM",
        isin: undefined,
        wkn: undefined,
      }),
    ).toEqual({
      isin: "US7475251036",
      wkn: "883121",
    });
  });

  it("stamps ISIN from symbol for stable keys", () => {
    expect(stampInstrumentIdsFromFields(symbolOnlyIsin)).toEqual({
      isin: "DE0007164600",
      wkn: null,
    });
    expect(instrumentIdentityKey(symbolOnlyIsin)).toBe("isin:DE0007164600");
  });

  it("keeps identity key after auto-remap so captain override applies", () => {
    const proposals = proposeInstrumentMapping([symbolOnlyIsin], refs);
    expect(proposals[0]?.identityKey).toBe("isin:DE0007164600");
    expect(proposals[0]?.isin).toBe("DE0007164600");
    expect(proposals[0]?.bankSymbol).toBe("DE0007164600");
    expect(proposals[0]?.proposedTicker).toBe("SAP");

    const remapped = remapParsedTransactionsWithRefs([symbolOnlyIsin], refs);
    const remappedRow = remapped[0];
    expect(remappedRow?.symbol).toBe("SAP");
    expect(remappedRow?.isin).toBe("DE0007164600");
    expect(remappedRow && instrumentIdentityKey(remappedRow)).toBe(
      "isin:DE0007164600",
    );

    const applied = applyInstrumentMapping(remapped, {
      "isin:DE0007164600": "MYSAP",
    });
    expect(applied[0]?.symbol).toBe("MYSAP");
    expect(applied[0]?.isin).toBe("DE0007164600");
  });

  it("clears stale importHashLegacy when rewriting symbol without externalRef", () => {
    const base = buildImportHashFields({
      date: "2024-01-01",
      account: "A",
      symbol: "OLD",
      type: "buy",
      qty: 1,
      price: 10,
    });
    const tx = {
      ...SAP_TX,
      symbol: "OLD",
      isin: "DE0007164600",
      accountName: "A",
      importHash: base.importHash,
      importHashLegacy: "STALE_LEGACY_HASH",
    } as ParsedTransaction;
    const [out] = applyInstrumentMapping([tx], {
      "isin:DE0007164600": "SAP",
    });
    expect(out?.symbol).toBe("SAP");
    expect(out?.importHashLegacy).toBeUndefined();
    expect(out?.importHash).not.toBe(base.importHash);
  });
});

function mapProposal(
  overrides: Partial<ImportInstrumentMapProposal> &
    Pick<
      ImportInstrumentMapProposal,
      "identityKey" | "matchKind" | "proposedTicker"
    >,
): ImportInstrumentMapProposal {
  return {
    bankSymbol: overrides.bankSymbol ?? overrides.proposedTicker,
    name: null,
    isin: null,
    wkn: null,
    proposedPricingTicker: null,
    candidates: [],
    tradeCount: 1,
    remapped: false,
    ...overrides,
  };
}

function txRow(
  overrides: Partial<ImportRowManifestEntry> &
    Pick<ImportRowManifestEntry, "row">,
): ImportRowManifestEntry {
  return {
    sheet: "transactions",
    status: "clean",
    flags: [],
    summary: "buy · 1.00 EUR",
    willImport: true,
    ...overrides,
  };
}

describe("focusInstrumentMapProposals", () => {
  it("drops a security whose trades will not be booked", () => {
    const focus = focusInstrumentMapProposals({
      proposals: [
        mapProposal({
          identityKey: "wkn:SKIP",
          matchKind: "new",
          proposedTicker: "SKIP",
        }),
        mapProposal({
          identityKey: "isin:HELD",
          matchKind: "existing",
          proposedTicker: "HELD",
          tradeCount: 2,
        }),
      ],
      entries: [
        txRow({
          row: 2,
          identityKey: "wkn:SKIP",
          status: "skipped",
          willImport: false,
        }),
        txRow({
          row: 3,
          identityKey: "isin:HELD",
          willImport: true,
          duplicateOnAccountIds: ["depot-1"],
        }),
      ],
      accountId: "depot-1",
    });

    expect(focus.decide).toEqual([]);
    expect(focus.known).toEqual([]);
  });

  it("keeps an existing name as a whisper when its trade will import", () => {
    const focus = focusInstrumentMapProposals({
      proposals: [
        mapProposal({
          identityKey: "isin:YPF",
          matchKind: "existing",
          proposedTicker: "YPF",
          tradeCount: 4,
          remapped: true,
        }),
      ],
      entries: [
        txRow({ row: 2, identityKey: "isin:YPF" }),
        txRow({
          row: 3,
          identityKey: "isin:YPF",
          status: "skipped",
          willImport: false,
        }),
      ],
      accountId: "depot-1",
    });

    expect(focus.decide).toEqual([]);
    expect(focus.known).toHaveLength(1);
    expect(focus.known[0]?.proposedTicker).toBe("YPF");
    expect(focus.known[0]?.tradeCount).toBe(1);
  });

  it("keeps a provisional symbol when that trade will import", () => {
    const focus = focusInstrumentMapProposals({
      proposals: [
        mapProposal({
          identityKey: "wkn:NEW000",
          matchKind: "provisional_id",
          proposedTicker: "NEW000",
          tradeCount: 4,
        }),
      ],
      entries: [
        txRow({ row: 2, identityKey: "wkn:NEW000" }),
        txRow({ row: 3, identityKey: "wkn:NEW000" }),
        txRow({
          row: 4,
          identityKey: "wkn:NEW000",
          status: "suspicious",
          willImport: false,
        }),
      ],
      accountId: null,
    });

    expect(focus.known).toEqual([]);
    expect(focus.decide).toHaveLength(1);
    expect(focus.decide[0]?.matchKind).toBe("provisional_id");
    expect(focus.decide[0]?.tradeCount).toBe(2);
  });

  it("keeps every proposal when rows are not stamped, and still splits existing", () => {
    const focus = focusInstrumentMapProposals({
      proposals: [
        mapProposal({
          identityKey: "isin:SAP",
          matchKind: "existing",
          proposedTicker: "SAP",
          tradeCount: 2,
        }),
        mapProposal({
          identityKey: "wkn:NEW000",
          matchKind: "new",
          proposedTicker: "NEW000",
          tradeCount: 5,
        }),
      ],
      entries: [
        txRow({ row: 2 }),
        {
          ...txRow({ row: 9, identityKey: "wkn:OTHER" }),
          sheet: "holdings",
        },
      ],
      accountId: null,
    });

    expect(focus.known.map((proposal) => proposal.identityKey)).toEqual([
      "isin:SAP",
    ]);
    expect(focus.known[0]?.tradeCount).toBe(2);
    expect(focus.decide.map((proposal) => proposal.identityKey)).toEqual([
      "wkn:NEW000",
    ]);
    expect(focus.decide[0]?.tradeCount).toBe(5);
  });
});
