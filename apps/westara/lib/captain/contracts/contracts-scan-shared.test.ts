import { describe, expect, it } from "vitest";

import {
  amountsWithinBand,
  buildContractRejectKey,
  type ContractScanBooking,
  chargesLookRecurring,
  collapseSuggestionsByRejectKey,
  contractDisplayNameFromPayee,
  contractMerchantKey,
  contractScanHistory,
  contractScanHistoryTooShort,
  rejectKeyBlocksCluster,
  scanContractSuggestions,
} from "@/lib/captain/contracts/contracts-scan-shared";

function booking(
  overrides: Partial<ContractScanBooking> &
    Pick<ContractScanBooking, "id" | "date">,
): ContractScanBooking {
  return {
    payee: "Telekom Deutschland GmbH",
    amount: 39.99,
    flow: "expense",
    category: "Utilities",
    transferPairId: null,
    contractId: null,
    ...overrides,
  };
}

describe("payee headlines", () => {
  it("does not persist envelope ciphertext as a name", () => {
    expect(contractDisplayNameFromPayee("enc:book:v1:abc")).toBe("");
    expect(contractDisplayNameFromPayee("Netflix")).toBe("Netflix");
  });

  it("names a contract from the counterpart, not the invoice line", () => {
    const payee =
      "congstar - eine Marke der Telekom\ncongstar Kundennummer 221 Rechnung 111 EREF: 1";
    expect(contractDisplayNameFromPayee(payee)).toBe(
      "congstar - eine Marke der Telekom",
    );
    expect(contractMerchantKey(payee)).toBe(
      "congstar - eine marke der telekom",
    );
    expect(
      contractMerchantKey(
        "congstar - eine Marke der Telekom\nRechnung 222 EREF: 9",
      ),
    ).toBe("congstar - eine marke der telekom");
  });
});

describe("amount band", () => {
  it("uses a wider band for utilities", () => {
    expect(amountsWithinBand(80, 100, true)).toBe(true);
    expect(amountsWithinBand(80, 100, false)).toBe(false);
    expect(amountsWithinBand(29.99, 31, false)).toBe(true);
  });
});

const MONTHLY_DATES = [
  "2026-01-05",
  "2026-02-04",
  "2026-03-05",
  "2026-04-05",
] as const;

function monthlySeries(
  overrides: Partial<ContractScanBooking> = {},
): ContractScanBooking[] {
  return MONTHLY_DATES.map((date, index) =>
    booking({
      id: `${overrides.payee ?? "row"}-${index}`,
      date,
      ...overrides,
    }),
  );
}

describe("reject key", () => {
  it("does not collapse Festnetz vs Mobilfunk at different amounts", () => {
    const festnetz = buildContractRejectKey({
      payee: "Telekom Deutschland GmbH",
      cadence: "monthly",
      medianAmount: 29.99,
      utility: false,
    });
    const mobilfunk = buildContractRejectKey({
      payee: "Telekom Deutschland GmbH",
      cadence: "monthly",
      medianAmount: 39.99,
      utility: false,
    });
    expect(festnetz).not.toBe(mobilfunk);
  });

  it("still blocks a reject key that stored the remittance core", () => {
    const stored =
      "congstar - eine marke der telekom\nrechnung 111 eref: 1|monthly|d|54.00";
    expect(
      rejectKeyBlocksCluster([stored], {
        payee: "congstar - eine Marke der Telekom\nRechnung 999 EREF: 2",
        cadence: "monthly",
        medianAmount: 54,
        utility: false,
      }),
    ).toBe(true);
  });

  it("blocks a later cluster inside the amount band, not only rounded euros", () => {
    const rejected = buildContractRejectKey({
      payee: "Netflix",
      cadence: "monthly",
      medianAmount: 13.99,
      utility: false,
    });
    expect(
      rejectKeyBlocksCluster([rejected], {
        payee: "Netflix",
        cadence: "monthly",
        medianAmount: 15.99,
        utility: false,
      }),
    ).toBe(true);
    expect(
      rejectKeyBlocksCluster(["netflix|monthly|d|14"], {
        payee: "Netflix",
        cadence: "monthly",
        medianAmount: 15.99,
        utility: false,
      }),
    ).toBe(true);
    expect(
      rejectKeyBlocksCluster([rejected], {
        payee: "Netflix",
        cadence: "monthly",
        medianAmount: 39.99,
        utility: false,
      }),
    ).toBe(false);
  });
});

describe("scanContractSuggestions", () => {
  it("proposes monthly same-payee clusters inside a 90-day window", () => {
    const rows = monthlySeries({ amount: 39.95 });
    rows[1] = booking({
      id: rows[1]?.id ?? "b",
      date: "2026-02-04",
      amount: 40.1,
    });
    rows[2] = booking({
      id: rows[2]?.id ?? "c",
      date: "2026-03-05",
      amount: 39.99,
    });
    const out = scanContractSuggestions({
      bookings: rows,
      rejectedKeys: new Set(),
      windowStart: "2026-01-01",
      windowEnd: "2026-04-10",
    });
    expect(out).toHaveLength(1);
    expect(out[0]?.cadence).toBe("monthly");
    expect(out[0]?.kindHint).toBe("utility");
    expect(out[0]?.evidenceTransactionIds).toHaveLength(4);
  });

  it("clusters invoice lines of one merchant and leaves a price step alone", () => {
    const series = [54, 54.39, 54.78, 55.49].map((amount, index) =>
      booking({
        id: `c-${index}`,
        date: MONTHLY_DATES[index] ?? "2026-01-05",
        payee: `congstar - eine Marke der Telekom\nRechnung ${100 + index} EREF: ${index}`,
        category: "Subscriptions",
        amount,
      }),
    );
    const step = booking({
      id: "step",
      date: "2026-05-28",
      payee: "congstar - eine Marke der Telekom\nRechnung 999 EREF: 9",
      category: "Subscriptions",
      amount: 59,
    });
    const out = scanContractSuggestions({
      bookings: [...series, step],
      rejectedKeys: new Set(),
      windowStart: "2026-01-01",
      windowEnd: "2026-06-01",
    });
    expect(out).toHaveLength(1);
    expect(out[0]?.displayName).toBe("congstar - eine Marke der Telekom");
    expect(out[0]?.evidenceTransactionIds).toEqual([
      "c-0",
      "c-1",
      "c-2",
      "c-3",
    ]);
  });

  it("splits Festnetz vs Mobilfunk at the same payee", () => {
    const festnetz = monthlySeries({
      payee: "Telekom Deutschland GmbH",
      category: "Subscriptions",
      amount: 29.99,
    });
    const mobilfunk = monthlySeries({
      payee: "Telekom Deutschland GmbH",
      category: "Subscriptions",
      amount: 39.99,
    }).map((row, index) => ({ ...row, id: `m-${index}` }));
    const out = scanContractSuggestions({
      bookings: [...festnetz, ...mobilfunk],
      rejectedKeys: new Set(),
      windowStart: "2026-01-01",
      windowEnd: "2026-04-10",
    });
    expect(out).toHaveLength(2);
    const amounts = out.map((row) => row.lastAmount).sort((a, b) => a - b);
    expect(amounts).toEqual([29.99, 39.99]);
  });

  it("keeps variable utilities in one cluster", () => {
    const amounts = [80, 95, 88, 102];
    const rows = monthlySeries({
      payee: "Stadtwerke",
      category: "Utilities",
      amount: 80,
    }).map((row, index) => ({
      ...row,
      amount: amounts[index] ?? row.amount,
    }));
    const out = scanContractSuggestions({
      bookings: rows,
      rejectedKeys: new Set(),
      windowStart: "2026-01-01",
      windowEnd: "2026-04-10",
    });
    expect(out).toHaveLength(1);
    expect(out[0]?.evidenceTransactionIds).toHaveLength(4);
  });

  it("skips sticky reject keys and already-linked bookings", () => {
    const rows = monthlySeries();
    const first = rows[0];
    if (!first) throw new Error("expected booking");
    const key = buildContractRejectKey({
      payee: first.payee,
      cadence: "monthly",
      medianAmount: 39.99,
      utility: true,
    });
    expect(
      scanContractSuggestions({
        bookings: rows,
        rejectedKeys: new Set([key]),
        windowStart: "2026-01-01",
        windowEnd: "2026-04-10",
      }),
    ).toEqual([]);
    expect(
      scanContractSuggestions({
        bookings: rows.map((row) => ({ ...row, contractId: "x" })),
        rejectedKeys: new Set(),
        windowStart: "2026-01-01",
        windowEnd: "2026-04-10",
      }),
    ).toEqual([]);
  });

  it("does not re-propose Netflix after a small price change on a sticky reject", () => {
    const rows = monthlySeries({
      payee: "Netflix",
      category: "Subscriptions",
      amount: 15.99,
    });
    const rejected = buildContractRejectKey({
      payee: "Netflix",
      cadence: "monthly",
      medianAmount: 13.99,
      utility: false,
    });
    expect(
      scanContractSuggestions({
        bookings: rows,
        rejectedKeys: new Set([rejected]),
        windowStart: "2026-01-01",
        windowEnd: "2026-04-10",
      }),
    ).toEqual([]);
  });

  it("does not re-propose a live overlay at the same payee and band", () => {
    const rows = monthlySeries({
      payee: "Netflix",
      category: "Subscriptions",
      amount: 13.99,
    });
    expect(
      scanContractSuggestions({
        bookings: rows,
        rejectedKeys: new Set(),
        existing: [
          {
            payee: "Netflix",
            cadence: "monthly",
            medianAmount: 13.99,
            utility: false,
            live: true,
          },
        ],
        windowStart: "2026-01-01",
        windowEnd: "2026-04-10",
      }),
    ).toEqual([]);
  });

  it("skips consumption categories and still proposes subscriptions", () => {
    const groceries = monthlySeries({
      payee: "REWE",
      category: "Groceries",
      amount: 82.4,
    });
    expect(
      scanContractSuggestions({
        bookings: groceries,
        rejectedKeys: new Set(),
        windowStart: "2026-01-01",
        windowEnd: "2026-04-10",
      }),
    ).toEqual([]);

    const streaming = monthlySeries({
      payee: "Netflix",
      category: "Subscriptions",
      amount: 13.99,
    });
    const out = scanContractSuggestions({
      bookings: streaming,
      rejectedKeys: new Set(),
      windowStart: "2026-01-01",
      windowEnd: "2026-04-10",
    });
    expect(out).toHaveLength(1);
    expect(out[0]?.displayName).toBe("Netflix");
    expect(out[0]?.kindHint).toBeNull();

    const loan = monthlySeries({
      payee: "ING DiBa",
      category: "Debt repayment",
      amount: 420,
    }).map((row, index) =>
      index === 1 ? { ...row, category: "Debt Repayment" } : row,
    );
    const loanOut = scanContractSuggestions({
      bookings: loan,
      rejectedKeys: new Set(),
      windowStart: "2026-01-01",
      windowEnd: "2026-04-10",
    });
    expect(loanOut).toHaveLength(1);
    expect(loanOut[0]?.kindHint).toBe("loan");
  });

  it("still scans uncategorized and miscellaneous payees", () => {
    const rows = monthlySeries({
      payee: "Stadtwerke",
      category: "Miscellaneous",
    }).map((row, index) => (index === 0 ? { ...row, category: "" } : row));
    expect(
      scanContractSuggestions({
        bookings: rows,
        rejectedKeys: new Set(),
        windowStart: "2026-01-01",
        windowEnd: "2026-04-10",
      }),
    ).toHaveLength(1);
  });

  it("does not scan a window shorter than 90 days", () => {
    expect(
      scanContractSuggestions({
        bookings: [
          booking({ id: "a", date: "2026-01-05" }),
          booking({ id: "b", date: "2026-02-04" }),
        ],
        rejectedKeys: new Set(),
        windowStart: "2026-01-01",
        windowEnd: "2026-02-15",
      }),
    ).toEqual([]);
  });

  it("does not scan when bookings span less than 90 days in a long window", () => {
    expect(
      scanContractSuggestions({
        bookings: [
          booking({ id: "a", date: "2026-03-01" }),
          booking({ id: "b", date: "2026-03-31" }),
        ],
        rejectedKeys: new Set(),
        windowStart: "2025-01-01",
        windowEnd: "2026-04-10",
      }),
    ).toEqual([]);
  });

  it("collapses shared reject keys into one inbox row", () => {
    const a = {
      displayName: "Telekom",
      category: "Utilities",
      lastAmount: 39.99,
      cadence: "monthly" as const,
      rejectKey: "telekom|monthly|d|39.99",
      evidenceTransactionIds: ["1"],
      kindHint: null,
      confidence: 0.6,
    };
    const collapsed = collapseSuggestionsByRejectKey([
      a,
      { ...a, evidenceTransactionIds: ["2"], lastAmount: 40.1 },
    ]);
    expect(collapsed).toHaveLength(1);
    expect(collapsed[0]?.evidenceTransactionIds).toEqual(["1", "2"]);
  });
});

describe("days a contract can be found in", () => {
  const span = (category: string, first: string, last: string) => ({
    category,
    first,
    last,
  });

  it("counts from the first to the last booking that could be one", () => {
    expect(
      contractScanHistory([
        span("Utilities", "2026-10-02", "2026-12-01"),
        span("Subscriptions", "2026-09-15", "2026-11-15"),
      ]),
    ).toEqual({ from: "2026-09-15", to: "2026-12-01" });
  });

  it("leaves out what is never a contract, as the scan does", () => {
    expect(
      contractScanHistory([span("Groceries", "2026-01-01", "2026-12-01")]),
    ).toBeNull();
    expect(contractScanHistory([])).toBeNull();
  });

  it("is too short under 90 days, exactly where the scan starts", () => {
    const short = { from: "2026-09-01", to: "2026-11-29" };
    const enough = { from: "2026-09-01", to: "2026-11-30" };
    expect(contractScanHistoryTooShort(short)).toBe(true);
    expect(contractScanHistoryTooShort(enough)).toBe(false);
    const found = (last: string) =>
      scanContractSuggestions({
        bookings: ["2026-09-01", "2026-10-01", "2026-10-31", last].map(
          (date, i) => booking({ id: String(i), date }),
        ),
        rejectedKeys: new Set(),
        windowStart: "2025-11-01",
        windowEnd: "2026-12-01",
      });
    expect(found(short.to)).toHaveLength(0);
    expect(found(enough.to)).toHaveLength(1);
  });
});

describe("chargesLookRecurring", () => {
  const charges = (...rows: [date: string, amount: number][]) =>
    chargesLookRecurring(rows.map(([date, amount]) => ({ date, amount })));

  it("takes three charges in three different months, whatever the amount", () => {
    expect(
      charges(["2026-01-05", 9.99], ["2026-02-07", 9.99], ["2026-03-04", 12]),
    ).toBe(true);
    // Billed every 30 days: twice in January, still three months.
    expect(
      charges(
        ["2026-01-01", 9.99],
        ["2026-01-31", 9.99],
        ["2026-03-02", 9.99],
        ["2026-04-01", 9.99],
      ),
    ).toBe(true);
  });

  it("leaves out three charges that share a month", () => {
    expect(
      charges(["2026-01-05", 5], ["2026-02-05", 5], ["2026-02-19", 5]),
    ).toBe(false);
  });

  it("takes two only with the same amount on the same day", () => {
    expect(charges(["2026-02-05", 9.99], ["2026-01-05", 9.99])).toBe(true);
    // A yearly bill: same month, another year.
    expect(charges(["2025-12-20", 120], ["2026-12-20", 120])).toBe(true);
    expect(charges(["2026-01-05", 9.99], ["2026-02-05", 10])).toBe(false);
    expect(charges(["2026-01-05", 9.99], ["2026-02-06", 9.99])).toBe(false);
    expect(charges(["2026-01-05", 9.99], ["2026-01-05", 9.99])).toBe(false);
  });

  it("asks nothing about one charge or none", () => {
    expect(charges(["2026-01-05", 9.99])).toBe(false);
    expect(charges()).toBe(false);
  });
});
