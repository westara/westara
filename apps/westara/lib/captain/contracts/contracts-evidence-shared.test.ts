import { describe, expect, it } from "vitest";

import {
  assignUnlinkedBookingsToContracts,
  bookingMatchesPayeeCore,
  bookingPayeeCoreKeys,
  type ContractEvidenceMatchTarget,
  contractAmountAfterEvidence,
  contractAmountsEqual,
  contractBookingAmountGroups,
  contractEvidenceFingerprint,
  contractPayeeCoreKey,
  createContractEvidenceRunCache,
  lastSeenFromEvidence,
  pickLiveContractForBooking,
  pickSplitAmountReplay,
  type UnlinkedBookingForContract,
} from "@/lib/captain/contracts/contracts-evidence-shared";

function target(
  partial: Pick<ContractEvidenceMatchTarget, "id" | "displayName"> &
    Partial<ContractEvidenceMatchTarget>,
): ContractEvidenceMatchTarget {
  return {
    status: "active",
    lastAmount: 13.99,
    kind: "streaming",
    category: "Subscriptions",
    linkedPayeeCores: [],
    ...partial,
  };
}

function booking(
  partial: Pick<UnlinkedBookingForContract, "id" | "payee"> &
    Partial<UnlinkedBookingForContract>,
): UnlinkedBookingForContract {
  return {
    amount: 13.99,
    flow: "expense",
    category: "Subscriptions",
    transferPairId: null,
    ...partial,
  };
}

const CONGSTAR_AUG =
  "congstar - eine Marke der Telekom\ncongstar Kundennummer 1234567890 Rechnung 111 EREF: 1 IBAN: DE00";
const CONGSTAR_SEP =
  "congstar - eine Marke der Telekom\ncongstar Kundennummer 1234567890 Rechnung 222 EREF: 2 IBAN: DE00";

describe("contract payee cores", () => {
  it("matches a later booking on display payee or bank payee", () => {
    expect(contractPayeeCoreKey("Netflix")).toBe("netflix");
    expect(bookingMatchesPayeeCore("NETFLIX.COM", null, "netflix.com")).toBe(
      true,
    );
    expect(
      bookingMatchesPayeeCore("Streaming", "NETFLIX.COM", "netflix.com"),
    ).toBe(true);
    expect(bookingMatchesPayeeCore("Disney+", null, "netflix")).toBe(false);
  });

  it("shares a merchant headline across invoice lines", () => {
    const aug = bookingPayeeCoreKeys(CONGSTAR_AUG, null);
    const sep = bookingPayeeCoreKeys(CONGSTAR_SEP, null);
    expect(aug).toContain("congstar - eine marke der telekom");
    expect(sep).toContain("congstar - eine marke der telekom");
    expect(aug).not.toEqual(sep);
  });
});

describe("lastSeenFromEvidence", () => {
  it("uses the newest linked Actual, not the stored snapshot order", () => {
    expect(
      lastSeenFromEvidence([
        { date: "2026-01-05", amount: 12.99 },
        { date: "2026-03-05", amount: 15.99 },
        { date: "2026-02-05", amount: 13.99 },
      ]),
    ).toBe(15.99);
  });

  it("returns null when nothing is linked", () => {
    expect(lastSeenFromEvidence([])).toBeNull();
  });
});

describe("contractAmountAfterEvidence", () => {
  const mixed = [
    { date: "2026-08-28", amount: -9.99 },
    { date: "2026-09-02", amount: -400 },
  ];

  it("keeps a captain amount when a later booking is a different charge", () => {
    expect(contractAmountAfterEvidence({ stored: 9.99, evidence: mixed })).toBe(
      9.99,
    );
  });

  it("fills from the newest booking only while the amount is empty", () => {
    expect(contractAmountAfterEvidence({ stored: null, evidence: mixed })).toBe(
      400,
    );
  });

  it("normalizes a negative stored snapshot without taking the other booking", () => {
    expect(
      contractAmountAfterEvidence({ stored: -9.99, evidence: mixed }),
    ).toBe(9.99);
  });
});

describe("contractBookingAmountGroups", () => {
  const bookings = [
    { id: "a", amount: -9.99 },
    { id: "b", amount: -9.99 },
    { id: "c", amount: -2.99 },
    { id: "d", amount: -400 },
    { id: "e", amount: -10.49 },
  ];

  it("offers an own contract only for amounts outside the band", () => {
    const groups = contractBookingAmountGroups({
      bookings,
      contractAmount: 9.99,
      category: "Subscriptions",
      kind: null,
    });
    const outside = groups.filter((group) => group.outside);
    expect(outside.map((group) => group.amount)).toEqual([2.99, 400]);
    expect(groups.find((group) => group.amount === 9.99)?.bookingIds).toEqual([
      "a",
      "b",
    ]);
    expect(groups.find((group) => group.amount === 10.49)?.outside).toBe(false);
  });

  it("does not offer a price step that replaces the contract amount", () => {
    const groups = contractBookingAmountGroups({
      bookings: [
        { id: "jan", amount: -9.99, date: "2026-01-05" },
        { id: "feb", amount: -9.99, date: "2026-02-05" },
        { id: "mar", amount: -12.99, date: "2026-03-05" },
        { id: "apr", amount: -12.99, date: "2026-04-05" },
      ],
      contractAmount: 9.99,
      category: "Subscriptions",
      kind: null,
    });
    expect(groups.find((group) => group.amount === 12.99)?.outside).toBe(false);
    expect(groups.find((group) => group.amount === 9.99)?.outside).toBe(false);
  });

  it("still offers a second amount that keeps running with the contract amount", () => {
    const groups = contractBookingAmountGroups({
      bookings: [
        { id: "a", amount: -29.99, date: "2026-01-05" },
        { id: "b", amount: -39.99, date: "2026-01-06" },
        { id: "c", amount: -29.99, date: "2026-02-05" },
        { id: "d", amount: -39.99, date: "2026-02-06" },
      ],
      contractAmount: 29.99,
      category: "Subscriptions",
      kind: "telecom",
    });
    expect(groups.find((group) => group.amount === 39.99)?.outside).toBe(true);
  });

  it("offers a one-off later charge that is not a repeating hike", () => {
    const groups = contractBookingAmountGroups({
      bookings: [
        { id: "jan", amount: -9.99, date: "2026-01-05" },
        { id: "feb", amount: -9.99, date: "2026-02-05" },
        { id: "odd", amount: -400, date: "2026-03-05" },
      ],
      contractAmount: 9.99,
      category: "Subscriptions",
      kind: null,
    });
    expect(groups.find((group) => group.amount === 400)?.outside).toBe(true);
    expect(groups.find((group) => group.amount === 9.99)?.outside).toBe(false);
  });

  it("still offers an outlier while the contract amount continues", () => {
    const groups = contractBookingAmountGroups({
      bookings: [
        { id: "jan", amount: -9.99, date: "2026-01-05" },
        { id: "odd", amount: -400, date: "2026-02-05" },
        { id: "mar", amount: -9.99, date: "2026-03-05" },
      ],
      contractAmount: 9.99,
      category: "Subscriptions",
      kind: null,
    });
    expect(groups.find((group) => group.amount === 400)?.outside).toBe(true);
  });

  it("keeps every group on the contract while the amount is empty", () => {
    const groups = contractBookingAmountGroups({
      bookings,
      contractAmount: null,
      category: "Subscriptions",
      kind: null,
    });
    expect(groups.every((group) => !group.outside)).toBe(true);
  });

  it("keeps a utility swing inside the wider band", () => {
    const groups = contractBookingAmountGroups({
      bookings: [
        { id: "a", amount: -40 },
        { id: "b", amount: -50 },
        { id: "c", amount: -80 },
      ],
      contractAmount: 40,
      category: "Housing",
      kind: "utility",
    });
    expect(groups.find((group) => group.amount === 50)?.outside).toBe(false);
    expect(groups.find((group) => group.amount === 80)?.outside).toBe(true);
  });
});

describe("assignUnlinkedBookingsToContracts", () => {
  it("picks the existing Netflix overlay for a later Actual", () => {
    expect(
      pickLiveContractForBooking(
        [target({ id: "netflix", displayName: "Netflix" })],
        booking({ id: "apr", payee: "Netflix", amount: 15.99 }),
      )?.id,
    ).toBe("netflix");
  });

  it("attaches later invoice rows when a linked booking already named the merchant", () => {
    const assigned = assignUnlinkedBookingsToContracts({
      contracts: [
        target({
          id: "congstar",
          displayName: "congstar",
          lastAmount: 59,
          kind: null,
          category: "Subscriptions",
          linkedPayeeCores: ["congstar - eine marke der telekom"],
        }),
      ],
      bookings: [
        booking({ id: "apr", payee: CONGSTAR_AUG, amount: 58 }),
        booking({ id: "sep", payee: CONGSTAR_SEP, amount: 57.5 }),
      ],
    });
    expect(assigned.get("congstar")).toEqual(["apr", "sep"]);
  });

  it("does not treat a short title as the merchant headline", () => {
    const assigned = assignUnlinkedBookingsToContracts({
      contracts: [
        target({
          id: "congstar",
          displayName: "congstar",
          linkedPayeeCores: [],
        }),
      ],
      bookings: [booking({ id: "apr", payee: CONGSTAR_AUG, amount: 54 })],
    });
    expect(assigned.size).toBe(0);
  });

  it("attaches a later same-title booking to the live contract", () => {
    const assigned = assignUnlinkedBookingsToContracts({
      contracts: [target({ id: "netflix", displayName: "Netflix" })],
      bookings: [
        booking({ id: "apr", payee: "Netflix", amount: 15.99 }),
        booking({
          id: "income",
          payee: "Netflix",
          amount: 15.99,
          flow: "income",
        }),
      ],
    });
    expect(assigned.get("netflix")).toEqual(["apr"]);
  });

  it("uses linked evidence cores so a renamed headline still matches history", () => {
    const assigned = assignUnlinkedBookingsToContracts({
      contracts: [
        target({
          id: "netflix",
          displayName: "Streaming",
          linkedPayeeCores: ["netflix.com"],
        }),
      ],
      bookings: [booking({ id: "apr", payee: "NETFLIX.COM" })],
    });
    expect(assigned.get("netflix")).toEqual(["apr"]);
  });

  it("does not reattach an outside amount after the split child is gone", () => {
    const assigned = assignUnlinkedBookingsToContracts({
      contracts: [
        target({
          id: "parent",
          displayName: "Netflix",
          lastAmount: 9.99,
          kind: "streaming",
          category: "Subscriptions",
        }),
      ],
      bookings: [booking({ id: "hike", payee: "Netflix", amount: 12.99 })],
    });
    expect(assigned.size).toBe(0);
    expect(
      pickLiveContractForBooking(
        [
          target({
            id: "parent",
            displayName: "Netflix",
            lastAmount: 9.99,
          }),
        ],
        booking({ id: "hike", payee: "Netflix", amount: 12.99 }),
      ),
    ).toBeNull();
  });

  it("still attaches a later booking when the contract amount is empty", () => {
    const assigned = assignUnlinkedBookingsToContracts({
      contracts: [
        target({
          id: "netflix",
          displayName: "Netflix",
          lastAmount: null,
        }),
      ],
      bookings: [booking({ id: "apr", payee: "Netflix", amount: 12.99 })],
    });
    expect(assigned.get("netflix")).toEqual(["apr"]);
  });

  it("does not attach to ended or rejected rows", () => {
    const assigned = assignUnlinkedBookingsToContracts({
      contracts: [
        target({ id: "ended", displayName: "Netflix", status: "ended" }),
        target({
          id: "rejected",
          displayName: "Netflix",
          status: "rejected",
        }),
      ],
      bookings: [booking({ id: "apr", payee: "Netflix" })],
    });
    expect(assigned.size).toBe(0);
  });

  it("splits Festnetz vs Mobilfunk by amount band", () => {
    const assigned = assignUnlinkedBookingsToContracts({
      contracts: [
        target({
          id: "festnetz",
          displayName: "Telekom Deutschland GmbH",
          lastAmount: 29.99,
          kind: "telecom",
          category: "Subscriptions",
        }),
        target({
          id: "mobilfunk",
          displayName: "Telekom Deutschland GmbH",
          lastAmount: 39.99,
          kind: "telecom",
          category: "Subscriptions",
        }),
      ],
      bookings: [
        booking({
          id: "m",
          payee: "Telekom Deutschland GmbH",
          amount: 40.1,
        }),
        booking({
          id: "f",
          payee: "Telekom Deutschland GmbH",
          amount: 29.5,
        }),
      ],
    });
    expect(assigned.get("mobilfunk")).toEqual(["m"]);
    expect(assigned.get("festnetz")).toEqual(["f"]);
  });

  it("skips an ambiguous amount when two contracts share a payee", () => {
    const assigned = assignUnlinkedBookingsToContracts({
      contracts: [
        target({
          id: "a",
          displayName: "Telekom",
          lastAmount: 80,
          kind: "utility",
          category: "Utilities",
        }),
        target({
          id: "b",
          displayName: "Telekom",
          lastAmount: 100,
          kind: "utility",
          category: "Utilities",
        }),
      ],
      bookings: [booking({ id: "mid", payee: "Telekom", amount: 90 })],
    });
    expect(assigned.size).toBe(0);
  });

  it("skips transfers", () => {
    const assigned = assignUnlinkedBookingsToContracts({
      contracts: [target({ id: "netflix", displayName: "Netflix" })],
      bookings: [
        booking({
          id: "pair",
          payee: "Netflix",
          transferPairId: "pair-1",
        }),
        booking({
          id: "cat",
          payee: "Netflix",
          category: "Account transfer",
        }),
      ],
    });
    expect(assigned.size).toBe(0);
  });
});

describe("pickSplitAmountReplay", () => {
  const child = {
    id: "child",
    displayName: "Netflix · 12,99",
    lastAmountCents: 1299,
    category: "Subscriptions",
    currency: "EUR",
    cadence: "monthly",
    createdAt: "2026-04-02T00:00:00.000Z",
    bookingCents: [1299],
    payeeKeys: ["netflix"],
  };

  const parentCreatedAt = "2026-01-01T00:00:00.000Z";

  it("returns the child that already holds this amount", () => {
    expect(
      pickSplitAmountReplay({
        amountCents: 1299,
        displayName: "Netflix · 12,99",
        parentCreatedAt,
        parentCategory: "Subscriptions",
        parentCurrency: "EUR",
        parentCadence: "monthly",
        parentPayeeKeys: ["netflix"],
        candidates: [child],
      })?.id,
    ).toBe("child");
  });

  it("matches a renamed child when the payee and amount are the same", () => {
    expect(
      pickSplitAmountReplay({
        amountCents: 1299,
        displayName: "Netflix · 12,99",
        parentCreatedAt,
        parentCategory: "Subscriptions",
        parentCurrency: "eur",
        parentCadence: "monthly",
        parentPayeeKeys: ["netflix"],
        candidates: [{ ...child, displayName: "Streaming" }],
      })?.id,
    ).toBe("child");
  });

  it("does not replay onto an older contract that only shares the merchant", () => {
    expect(
      pickSplitAmountReplay({
        amountCents: 1299,
        displayName: "Netflix · 12,99",
        parentCreatedAt,
        parentCategory: "Subscriptions",
        parentCurrency: "EUR",
        parentCadence: "monthly",
        parentPayeeKeys: ["netflix"],
        candidates: [
          {
            ...child,
            id: "older",
            displayName: "Streaming",
            createdAt: "2025-06-01T00:00:00.000Z",
          },
        ],
      }),
    ).toBeNull();
  });

  it("does not replay onto a contract that does not hold the bookings", () => {
    expect(
      pickSplitAmountReplay({
        amountCents: 1299,
        displayName: "Netflix · 12,99",
        parentCreatedAt,
        parentCategory: "Subscriptions",
        parentCurrency: "EUR",
        parentCadence: "monthly",
        parentPayeeKeys: ["netflix"],
        candidates: [{ ...child, bookingCents: [] }],
      }),
    ).toBeNull();
  });
});

describe("contractAmountsEqual", () => {
  it("compares cents so last-seen persist can no-op", () => {
    expect(contractAmountsEqual(13.99, 13.9900001)).toBe(true);
    expect(contractAmountsEqual(13.99, 15.99)).toBe(false);
    expect(contractAmountsEqual(null, 13.99)).toBe(false);
  });
});

describe("contractEvidenceFingerprint", () => {
  const base = {
    day: "2025-11-07",
    bookingCount: 4011,
    bookingsChangedAt: "7187584496686.618093",
    contractCount: 33,
    contractsChangedAt: "59040767270.887",
  };

  it("is stable for the same state", () => {
    expect(contractEvidenceFingerprint(base)).toBe(
      contractEvidenceFingerprint({ ...base }),
    );
  });

  it("moves with every input the attach depends on", () => {
    const fp = contractEvidenceFingerprint(base);
    for (const change of [
      { day: "2025-11-08" },
      { bookingCount: 4010 },
      { bookingsChangedAt: "7187584496687.000001" },
      { contractCount: 34 },
      { contractsChangedAt: null },
    ]) {
      expect(contractEvidenceFingerprint({ ...base, ...change })).not.toBe(fp);
    }
  });

  it("tells an empty book from a book with no change times", () => {
    expect(
      contractEvidenceFingerprint({
        ...base,
        bookingCount: 0,
        bookingsChangedAt: null,
      }),
    ).not.toBe(
      contractEvidenceFingerprint({
        ...base,
        bookingCount: 0,
        bookingsChangedAt: "0",
      }),
    );
  });
});

describe("createContractEvidenceRunCache", () => {
  it("is current only for the fingerprint of the last finished run", () => {
    const runs = createContractEvidenceRunCache();
    expect(runs.isCurrent("u-1", "a")).toBe(false);
    runs.remember("u-1", "a");
    expect(runs.isCurrent("u-1", "a")).toBe(true);
    expect(runs.isCurrent("u-1", "b")).toBe(false);
    expect(runs.isCurrent("u-2", "a")).toBe(false);
  });

  it("forgets a book before a run, so a failed run is not skipped next time", () => {
    const runs = createContractEvidenceRunCache();
    runs.remember("u-1", "a");
    runs.forget("u-1");
    expect(runs.isCurrent("u-1", "a")).toBe(false);
  });

  it("stays bounded: a full cache starts over instead of growing", () => {
    const runs = createContractEvidenceRunCache(2);
    runs.remember("u-1", "a");
    runs.remember("u-2", "b");
    runs.remember("u-1", "c"); // known book: no reset
    expect(runs.isCurrent("u-2", "b")).toBe(true);
    runs.remember("u-3", "d"); // third book: starts over
    expect(runs.isCurrent("u-1", "c")).toBe(false);
    expect(runs.isCurrent("u-3", "d")).toBe(true);
  });
});
