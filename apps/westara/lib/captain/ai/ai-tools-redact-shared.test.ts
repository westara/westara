import { describe, expect, it } from "vitest";
import {
  AI_QUERY_ACTUALS_MAX,
  capRows,
  projectQueryActuals,
  projectQueryHoldings,
  redactIbanLikeTokens,
  redactXaiOutbound,
} from "@/lib/captain/ai/ai-tools-redact-shared";
import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";
import { isValidIban } from "@/lib/observability/pii-redact-shared";

const COMPACT_IBAN = "DE89" + "3704" + "0044" + "0532" + "0130" + "00";
const SPACED_IBAN = COMPACT_IBAN.replace(/(.{4})/g, "$1 ").trim();

describe("redactIbanLikeTokens", () => {
  it("strips spaced German IBAN-like tokens from a payee headline", () => {
    const redacted = redactIbanLikeTokens(`REWE SAGT DANKE ${SPACED_IBAN}`);
    expect(redacted).not.toMatch(/DE89/i);
    expect(redacted).not.toMatch(/3704/);
    expect(redacted).toContain("REWE SAGT DANKE");
    expect(redacted).toContain("[account]");
  });

  it("strips compact IBAN-like tokens", () => {
    const redacted = redactIbanLikeTokens(`Salary ${COMPACT_IBAN}`);
    expect(redacted).not.toMatch(/DE89/i);
    expect(redacted).toBe("Salary [account]");
  });

  it("keeps last-4 already shown in the UI", () => {
    expect(redactIbanLikeTokens("Giro · 4321")).toBe("Giro · 4321");
  });

  it("strips an IBAN glued to the IBAN label, dotted IBANs, and short KTO/BLZ numbers", () => {
    expect(redactIbanLikeTokens(`Payee IBAN${COMPACT_IBAN}`)).toBe(
      "Payee IBAN[account]",
    );
    expect(redactIbanLikeTokens("Rent DE89.3704.0044.0532.0130.00 today")).toBe(
      "Rent [account] today",
    );
    expect(redactIbanLikeTokens("KTO 532013000 BLZ 37040044")).toBe(
      "KTO [account] BLZ [account]",
    );
    expect(redactIbanLikeTokens("Konto: 532013000")).toBe("Konto: [account]");
  });
});

describe("query_actuals row cap", () => {
  it("caps projected actuals at the catalog limit", () => {
    const rows = Array.from({ length: AI_QUERY_ACTUALS_MAX + 5 }, (_, i) => ({
      date: "2026-08-01",
      payee: `Payee ${i}`,
      amount: 10 + i,
      category: "Groceries",
      accountId: "acc-1",
    }));
    const result = projectQueryActuals({
      rows,
      accounts: [{ id: "acc-1", name: "Giro", ibanLast4: "4321" }],
      year: 2026,
      month: 8,
    });
    expect(result.rows).toHaveLength(AI_QUERY_ACTUALS_MAX);
    expect(result.truncated).toBe(true);
    expect(result.total).toBe(AI_QUERY_ACTUALS_MAX + 5);
    expect(result.rows[0]?.accountName).toBe("Giro");
    expect(result.rows[0]?.accountLast4).toBe("4321");
  });

  it("redacts IBAN-like tokens on payee and account name", () => {
    const result = projectQueryActuals({
      rows: [
        {
          date: "2026-08-03",
          payee: `Miete ${SPACED_IBAN}`,
          amount: 1200,
          category: "Housing",
          accountId: "acc-1",
        },
      ],
      accounts: [
        {
          id: "acc-1",
          name: `Giro ${COMPACT_IBAN}`,
          ibanLast4: "3000",
        },
      ],
      year: 2026,
      month: 8,
    });
    expect(result.rows[0]?.payee).not.toMatch(/DE89/i);
    expect(result.rows[0]?.accountName).not.toMatch(/DE89/i);
    expect(result.rows[0]?.accountLast4).toBe("3000");
  });

  it("does not project leftover identity.category on a split booking", () => {
    const result = projectQueryActuals({
      rows: [
        {
          date: "2026-09-01",
          payee: "Amazon EU",
          amount: 87.43,
          category: "Other",
          accountId: "acc-1",
          splitRole: "identity",
          splitLegCount: 3,
        },
      ],
      accounts: [{ id: "acc-1", name: "Giro", ibanLast4: "4321" }],
      year: 2026,
      month: 9,
    });
    expect(result.rows[0]?.category).toBe("parts");
    expect(result.rows[0]?.category).not.toBe("Other");
    expect(result.rows[0]?.splitPartCount).toBe(3);
    expect(result.rows[0]?.amount).toBe(87.43);
  });
});

describe("capRows", () => {
  it("does not truncate when under the limit", () => {
    expect(capRows([1, 2, 3], 5)).toEqual({
      rows: [1, 2, 3],
      truncated: false,
      total: 3,
    });
  });
});

function fleetStub(
  overrides: Partial<FleetRow> & Pick<FleetRow, "symbol" | "assetClass">,
): FleetRow {
  return {
    id: overrides.id ?? overrides.symbol,
    name: null,
    accountId: "a",
    accountName: "Depot",
    accountColor: null,
    ownerLabel: null,
    currency: "EUR",
    quantity: 1,
    avgCost: null,
    costBasis: null,
    lastPrice: null,
    marketValue: null,
    unrealizedPnl: null,
    unrealizedPct: null,
    sharePnl: null,
    lastPurchaseDate: null,
    dayChangePct: null,
    weightPct: null,
    sector: null,
    roic: null,
    ev: null,
    ebitda: null,
    notes: null,
    momentum: {
      score: null,
      signal: null,
      rsi14: null,
      macd: null,
      macdSignal: null,
      strength52w: null,
    },
    sparklineCloses: [],
    pricingTicker: null,
    instrumentIsin: null,
    instrumentWkn: null,
    priceFeedStatus: "live",
    priceUpdatedAt: null,
    ...overrides,
  };
}

describe("projectQueryHoldings", () => {
  it("drops cash rows and keeps visible Fleet fields", () => {
    const result = projectQueryHoldings([
      fleetStub({ symbol: "CASH", assetClass: "cash", marketValue: 100 }),
      fleetStub({
        symbol: "VWCE",
        assetClass: "etf",
        accountName: "Depot",
        avgCost: 120,
        marketValue: 1300,
        dayChangePct: 0.4,
        weightPct: 12,
      }),
    ]);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({
      symbol: "VWCE",
      assetClass: "etf",
      weightPct: 12,
      marketValue: 1300,
      dayChangePct: 0.4,
      avgCost: 120,
      accountName: "Depot",
    });
  });

  it("strips avg cost when All is marked-value only", () => {
    const result = projectQueryHoldings(
      [
        fleetStub({
          symbol: "VWCE",
          assetClass: "etf",
          avgCost: 120,
          marketValue: 1300,
        }),
      ],
      undefined,
      { includeAvgCost: false },
    );
    expect(result.rows[0]?.avgCost).toBeNull();
    expect(result.rows[0]?.marketValue).toBe(1300);
  });
});

describe("redactXaiOutbound (L-66)", () => {
  it("redacts IBANs in system and prompt", () => {
    const out = redactXaiOutbound({
      system: "ctx DE89 3704 0044 0532 0130 00",
      prompt: "pay DE89370400440532013000 now",
      extra: 1,
    });
    expect(out.system).not.toContain("DE89");
    expect(out.prompt).not.toContain("DE89");
    expect(out.prompt).toContain("[account]");
    expect(out.extra).toBe(1);
  });
  it("keeps ISINs intact (instrument-isin-suggest path)", () => {
    const out = redactXaiOutbound({ prompt: '{"isin":"US0378331005"}' });
    expect(out.prompt).toContain("US0378331005");
  });
});

describe("redactIbanLikeTokens (AI layer): strict, no over-redaction", () => {
  it.each([
    ["two ISINs in one sentence", "Kauf US0378331005 und DE0005140008"],
    ["calendar week prose", "KW42 Einkauf bei Edeka"],
    ["letter-led UUID", "ab12cdef-1234-4abc-9def-123456789abc"],
    ["amounts", "1.234,56 und 12345678,90"],
  ])("keeps %s", (_label, text) => {
    expect(redactIbanLikeTokens(text)).toBe(text);
  });

  it("does not join across two line breaks", () => {
    const text = "DE89 3704\n0044\n0532 0130 00";
    expect(redactIbanLikeTokens(text)).toBe(text);
  });
  it("redacts NBSP and line-broken valid IBANs", () => {
    expect(redactIbanLikeTokens("DE89 3704 0044\n0532 0130 00")).toBe(
      "[account]",
    );
    expect(
      redactIbanLikeTokens(
        "DE89\u00a03704\u00a00044\u00a00532\u00a00130\u00a000",
      ),
    ).toBe("[account]");
  });
});

describe("redactIbanLikeTokens (AI layer): near-IBAN pass", () => {
  it.each([
    [
      "typo IBAN (one digit wrong)",
      "pay DE89 3704 0044 0532 0131 00",
      "pay [account]",
    ],
    [
      "DE00 bad check digits",
      "x DE00 1234 5678 9012 3456 78 y",
      "x [account] y",
    ],
    ["truncated by one", "x DE89 3704 0044 0532 0130 0 y", "x [account] y"],
    [
      "typo IBAN keeps the next word",
      "DE89 3704 0044 0532 0131 00 bezahlt",
      "[account] bezahlt",
    ],
  ])("redacts %s", (_label, text, expected) => {
    expect(redactIbanLikeTokens(text)).toBe(expected);
  });

  it.each([
    ["two ISINs", "Kauf US0378331005 und DE0005140008"],
    ["ISIN followed by words", "Kauf DE0005140008 Deutsche Bank Aktie heute"],
    ["calendar week prose", "KW42 Einkauf bei Edeka"],
    ["letter-led UUID", "ab12cdef-1234-4abc-9def-123456789abc"],
    ["amounts", "1.234,56 und 12345678,90"],
  ])("keeps %s", (_label, text) => {
    expect(redactIbanLikeTokens(text)).toBe(text);
  });
});

/** Self-attack table: DE/EN prose, kept vs redacted. */
const NBSP_DE = "DE89\u00a03704\u00a00044\u00a00532\u00a00130\u00a000";
const SELF_ATTACK: readonly [string, string, string][] = [
  // kept
  [
    "two FR ISINs",
    "FR0000120271 und FR0000131104 kaufen",
    "FR0000120271 und FR0000131104 kaufen",
  ],
  [
    "order no + ISO date",
    "Bestellung DE123456789 vom 2026-10-18",
    "Bestellung DE123456789 vom 2026-10-18",
  ],
  [
    "groups + word + number",
    "DE12 3456 7890 Kunde 1234",
    "DE12 3456 7890 Kunde 1234",
  ],
  [
    "US + DE ISIN",
    "Kauf US0378331005 und DE0005140008",
    "Kauf US0378331005 und DE0005140008",
  ],
  [
    "NL + GB ISIN in EN",
    "Buy NL0011794037 (ASML) and GB0002374006 today",
    "Buy NL0011794037 (ASML) and GB0002374006 today",
  ],
  ["KW number", "KW42 Einkauf bei Edeka", "KW42 Einkauf bei Edeka"],
  [
    "dashed order id",
    "Order AT-2026-10-18-0042 shipped",
    "Order AT-2026-10-18-0042 shipped",
  ],
  [
    "invoice + DE date",
    "Rechnung RE-2026-00123 vom 18.10.2026",
    "Rechnung RE-2026-00123 vom 18.10.2026",
  ],
  [
    "DE phone numbers",
    "Tel. +49 30 12345678 oder 0171 2345678",
    "Tel. +49 30 12345678 oder 0171 2345678",
  ],
  [
    "UK phone number",
    "Call +44 20 7946 0958 before 5pm",
    "Call +44 20 7946 0958 before 5pm",
  ],
  [
    "postcodes",
    "PLZ 10115 Berlin, DE-80331 München",
    "PLZ 10115 Berlin, DE-80331 München",
  ],
  [
    "tickers",
    "Ticker AAPL, MSFT and SAP.DE up 2%",
    "Ticker AAPL, MSFT and SAP.DE up 2%",
  ],
  [
    "letter-led UUID",
    "ab12cdef-1234-4abc-9def-123456789abc",
    "ab12cdef-1234-4abc-9def-123456789abc",
  ],
  [
    "registry-led UUID",
    "de12cdef-1234-4abc-9def-123456789abc",
    "de12cdef-1234-4abc-9def-123456789abc",
  ],
  [
    "amounts",
    "Betrag 1.234,56 € und 12.345.678,90 €",
    "Betrag 1.234,56 € und 12.345.678,90 €",
  ],
  [
    "flight + date",
    "Flight DE1234 on 2026-10-18 gate A12",
    "Flight DE1234 on 2026-10-18 gate A12",
  ],
  [
    "short NL prefix in prose",
    "NL12 ABNA in de omschrijving",
    "NL12 ABNA in de omschrijving",
  ],
  [
    "GB year prose",
    "GB 2026 Q3 revenue 1,234,567",
    "GB 2026 Q3 revenue 1,234,567",
  ],
  // redacted
  [
    "DE valid + word",
    "Miete an DE89 3704 0044 0532 0130 00 bezahlt",
    "Miete an [account] bezahlt",
  ],
  ["DE typo", "Typo DE89 3704 0044 0532 0131 00 ok", "Typo [account] ok"],
  [
    "DE split by line break",
    "split DE89 3704 0044\n0532 0130 00 end",
    "split [account] end",
  ],
  ["DE NBSP", `an ${NBSP_DE} danke`, "an [account] danke"],
  ["GB valid", "Pay GB82 WEST 1234 5698 7654 32 now", "Pay [account] now"],
  ["GB typo", "Pay GB82 WEST 1234 5698 7654 33 now", "Pay [account] now"],
  ["NL valid", "NL91 ABNA 0417 1643 00 bedankt", "[account] bedankt"],
  ["NL typo compact", "NL91ABNA0417164301 typo", "[account] typo"],
  ["FR valid", "FR14 2004 1010 0505 0001 3M02 606 merci", "[account] merci"],
  ["FR truncated", "FR14 2004 1010 0505 0001 3M02 60 short", "[account] short"],
  [
    "MT valid",
    "MT84 MALT 0110 0001 2345 MTLC AST0 01S valid",
    "[account] valid",
  ],
  ["MT typo", "MT00 MALT 0110 0001 2345 MTLC AST0 01S typo", "[account] typo"],
  ["AT valid", "AT61 1904 3002 3457 3201 danke", "[account] danke"],
  ["AT typo dashed", "AT61-1904-3002-3457-3200 typo", "[account] typo"],
  ["AT compact + full stop", "IBAN: AT611904300234573201.", "IBAN: [account]."],
  // round 4/5: valid pass tolerates any separator mix (checksum decides)
  ["DE mixed space + dash", "DE89 3704-0044 0532 0130 00", "[account]"],
  ["DE double-spaced", "DE89  3704  0044  0532  0130  00", "[account]"],
  [
    "DE one double space",
    "an DE89  3704 0044 0532 0130 00 heute",
    "an [account] heute",
  ],
  ["DE dot + space", "DE89. 3704 0044 0532 0130 00", "[account]"],
  ["DE slashes", "Konto DE89/3704/0044/0532/0130/00 ok", "Konto [account] ok"],
  [
    "GB tab + NBSP mix",
    "GB82\tWEST\u00a01234 5698\u202f7654 32.",
    "[account].",
  ],
];

describe("AI-layer IBAN self-attack table", () => {
  it.each(SELF_ATTACK)("%s", (_label, input, expected) => {
    expect(redactIbanLikeTokens(input)).toBe(expected);
  });
});

/** Logs (pii-redact-shared) must redact at least what the AI layer does. */
function removedByAi(input: string, aiOut: string): string {
  let p = 0;
  while (p < input.length && input[p] === aiOut[p]) p += 1;
  let q = 0;
  while (
    q < input.length - p &&
    input[input.length - 1 - q] === aiOut[aiOut.length - 1 - q]
  )
    q += 1;
  return input.slice(p, input.length - q);
}

describe("logs redact at least what the AI layer does (self-attack table)", () => {
  it.each(SELF_ATTACK.filter(([, input, expected]) => input !== expected))(
    "%s",
    async (_label, input) => {
      const { redactIbanLikeTokens: logs } = await import(
        "@/lib/observability/pii-redact-shared"
      );
      const removed = removedByAi(input, redactIbanLikeTokens(input));
      const out = logs(input);
      expect(out).toContain("[account]");
      expect(out).not.toContain(removed.replace("[account]", "").trim());
    },
  );
});

/** Generated matrix: 8 valid IBANs x separator mixes x sentence contexts. */
const MATRIX_IBANS = [
  "DE89370400440532013000",
  "GB82WEST12345698765432",
  "NL91ABNA0417164300",
  "FR1420041010050500013M02606",
  "MT84MALT011000012345MTLCAST001S",
  "AT611904300234573201",
  "CH9300762011623852957",
  "IT60X0542811101000000123456",
];
const MIXED = [" ", "-", ".", "\u00a0", "/", "  ", ". "];
const SEPARATORS: Record<string, (i: number) => string> = {
  compact: () => "",
  space: () => " ",
  "double space": () => "  ",
  NBSP: () => "\u00a0",
  "narrow NBSP": () => "\u202f",
  "line break": (i) => (i === 2 ? "\n" : " "),
  dash: () => "-",
  dot: () => ".",
  slash: () => "/",
  "dot + space": () => ". ",
  mixed: (i) => MIXED[i % MIXED.length] ?? " ",
};
const CONTEXTS: [string, (iban: string) => string, string][] = [
  ["bare", (x) => x, "[account]"],
  [
    "DE sentence",
    (x) => `Bitte an ${x} überweisen.`,
    "Bitte an [account] überweisen.",
  ],
  ["EN sentence", (x) => `Pay ${x} by Friday`, "Pay [account] by Friday"],
  ["label + comma", (x) => `IBAN: ${x}, danke`, "IBAN: [account], danke"],
  ["parentheses", (x) => `(${x})`, "([account])"],
];
function printed(compact: string, sep: (i: number) => string): string {
  const groups = compact.match(/.{1,4}/g) ?? [];
  return groups.map((g, i) => (i === 0 ? g : sep(i - 1) + g)).join("");
}
const MATRIX: [string, string, string][] = [];
for (const iban of MATRIX_IBANS) {
  for (const [sepName, sep] of Object.entries(SEPARATORS)) {
    for (const [ctxName, wrap, expected] of CONTEXTS) {
      MATRIX.push([
        `${iban.slice(0, 2)} ${sepName} ${ctxName}`,
        wrap(printed(iban, sep)),
        expected,
      ]);
    }
  }
}
const MATRIX_NEGATIVES = [
  "Kauf US0378331005, DE0005140008 und FR0000120271 heute",
  "ISINs: NL0011794037 / GB0002374006 / CH0012032048",
  "Bestellung DE123456789 vom 2026-10-18",
  "Order #DE-2026-10-18-0042 / Ref 2026/10/18",
  "Datum 18.10.2026, Uhrzeit 14:30, KW42",
  "Tel. +49 (0)30 1234 5678 / +41 44 668 18 00",
  "Call +44 20 7946 0958 or 0800 123 4567",
  "de12cdef-1234-4abc-9def-123456789abc",
  "ab12cdef-1234-4abc-9def-123456789abc",
  "PLZ 10115 / AT-1010 Wien / CH-8001 Zürich",
  "Betrag 1.234,56 € / 12.345.678,90 €",
  "Ticker SAP.DE, NESN.SW, ASML.AS",
];

describe("generated IBAN matrix (AI layer)", () => {
  it("has the expected size", () => {
    expect(MATRIX.length).toBe(
      MATRIX_IBANS.length * Object.keys(SEPARATORS).length * CONTEXTS.length,
    );
    for (const iban of MATRIX_IBANS) expect(isValidIban(iban), iban).toBe(true);
  });
  it.each(MATRIX)("redacts %s", (_label, input, expected) => {
    expect(redactIbanLikeTokens(input)).toBe(expected);
  });
  it.each(MATRIX_NEGATIVES)("keeps %s", (input) => {
    expect(redactIbanLikeTokens(input)).toBe(input);
  });
  it.each(MATRIX)("logs also redact %s", async (_label, input, expected) => {
    const { redactIbanLikeTokens: logs } = await import(
      "@/lib/observability/pii-redact-shared"
    );
    expect(logs(input)).toBe(expected);
  });
});
