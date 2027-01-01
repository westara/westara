import { describe, expect, it } from "vitest";

import { contractBookingAmountGroups } from "@/lib/captain/contracts/contracts-evidence-shared";
import {
  type ContractPriceRow,
  contractPriceChanges,
  openContractSuggestions,
} from "@/lib/captain/contracts/contracts-price-change-shared";

type Charge = [date: string, amount: number];

function row(
  id: string,
  status: ContractPriceRow["status"],
  payee: string,
  charges: Charge[],
  extra: Partial<ContractPriceRow> = {},
): ContractPriceRow {
  return {
    id,
    userId: "captain",
    status,
    displayName: payee,
    category: "Childcare & School",
    kind: null,
    currency: "EUR",
    cadence: "monthly",
    lastAmount: Math.abs(charges[0]?.[1] ?? 0),
    evidenceBookings: charges.map(([date, amount], index) => ({
      id: `${id}-${index}`,
      date,
      amount,
      payee,
    })),
    ...extra,
  };
}

const school = row(
  "school",
  "active",
  "Musterschule Frankfurt Gm",
  [
    ["2026-05-04", 500],
    ["2026-04-07", 525],
    ["2026-04-01", 500],
    ["2026-03-02", 500],
  ],
  // The captain typed the name, with a slip.
  { displayName: "Musterschule Frankfurt GmnH", lastAmount: 500 },
);
const schoolAutumn = row("autumn", "suggested", "Musterschule Frankfurt GmbH", [
  ["2026-10-01", 450],
  ["2026-09-01", 450],
  ["2026-08-03", 450],
]);
const schoolWinter = row("winter", "suggested", "Musterschule Frankfurt Gm", [
  ["2026-12-01", 450],
  ["2026-11-02", 450],
]);

describe("contractPriceChanges", () => {
  it("reads a new price from the same payee as one change, not new contracts", () => {
    const rows = [schoolWinter, school, schoolAutumn];
    const changes = contractPriceChanges(rows);
    expect(changes.byContractId.get("school")).toEqual({
      contractId: "school",
      from: 500,
      to: 450,
      direction: "lower",
      sinceIso: "2026-08-03",
      suggestionIds: ["autumn", "winter"],
    });
    expect(openContractSuggestions(rows, changes)).toEqual([]);
  });

  it("keeps an older price out of the suggestions and names it", () => {
    const power = { category: "Utilities", kind: "utility" as const };
    const rows = [
      row(
        "power",
        "active",
        "Stadtwerk AG",
        [
          ["2026-12-08", 176],
          ["2026-11-09", 176],
        ],
        power,
      ),
      row(
        "power-old",
        "suggested",
        "Stadtwerk AG",
        [
          ["2026-05-07", 124],
          ["2026-04-07", 124],
        ],
        power,
      ),
    ];
    const changes = contractPriceChanges(rows);
    expect(changes.byContractId.size).toBe(0);
    expect(changes.formerByContractId.get("power")).toEqual({
      amount: 124,
      untilIso: "2026-05-07",
    });
    expect(openContractSuggestions(rows, changes)).toEqual([]);
  });

  it("offers a second contract while both prices are charged", () => {
    const rows = [
      row("line", "active", "Telefon GmbH", [
        ["2026-12-01", 40],
        ["2026-11-01", 40],
        ["2026-10-01", 40],
      ]),
      row("mobile", "suggested", "Telefon GmbH", [
        ["2026-12-15", 30],
        ["2026-11-15", 30],
      ]),
    ];
    const changes = contractPriceChanges(rows);
    expect(changes.byContractId.size).toBe(0);
    expect(openContractSuggestions(rows, changes).map((r) => r.id)).toEqual([
      "mobile",
    ]);
  });

  it("does not guess between two contracts, or two new prices, at one payee", () => {
    const ended = (id: string, amount: number) =>
      row(id, "active", "Telefon GmbH", [
        ["2026-06-01", amount],
        ["2026-05-01", amount],
      ]);
    const next = (id: string, amount: number, day: string) =>
      row(id, "suggested", "Telefon GmbH", [
        [`2026-10-${day}`, amount],
        [`2026-09-${day}`, amount],
      ]);
    for (const rows of [
      [ended("a", 40), ended("b", 35), next("n", 45, "01")],
      [ended("a", 40), next("n", 45, "01"), next("m", 30, "15")],
    ]) {
      const changes = contractPriceChanges(rows);
      expect(changes.byContractId.size).toBe(0);
      expect(openContractSuggestions(rows, changes)).toHaveLength(
        rows.filter((r) => r.status === "suggested").length,
      );
    }
  });

  it.each([
    ["another cadence", { cadence: "yearly" as const }],
    ["another person's book", { userId: "partner" }],
    ["another currency", { currency: "USD" }],
    ["a contract that is not active", { status: "ended" as const }],
    ["a price more than twice as high", { lastAmount: 200 }],
    ["no linked booking to compare", { evidenceBookings: [] }],
  ])("leaves the suggestion alone: %s", (_label, extra) => {
    const rows = [{ ...school, ...extra }, schoolAutumn];
    const changes = contractPriceChanges(rows);
    expect(changes.byContractId.size).toBe(0);
    expect(openContractSuggestions(rows, changes)).toHaveLength(1);
  });

  it("leaves other payees alone, also with a shared legal form", () => {
    const other = { ...schoolAutumn, displayName: "Andere Schule GmbH" };
    const rows = [
      school,
      {
        ...other,
        evidenceBookings: other.evidenceBookings.map((b) => ({
          ...b,
          payee: "Andere Schule GmbH",
        })),
      },
    ];
    expect(contractPriceChanges(rows).byContractId.size).toBe(0);
  });

  it("waits for a second month at the new price", () => {
    const once = { ...schoolWinter };
    once.evidenceBookings = once.evidenceBookings.slice(0, 1);
    expect(contractPriceChanges([school, once]).byContractId.size).toBe(0);
  });
});

describe("a price change on linked bookings", () => {
  const stream = (charges: Charge[], extra: Partial<ContractPriceRow> = {}) =>
    row("stream", "active", "Stream", charges, {
      category: "Subscriptions",
      kind: "streaming",
      lastAmount: 9.99,
      ...extra,
    });
  const step = (to: number): Charge[] => [
    ["2026-10-01", -to],
    ["2026-09-01", -to],
    ["2026-08-01", -9.99],
    ["2026-07-01", -9.99],
  ];

  it.each([
    [12.99, "higher"],
    [7.99, "lower"],
  ])("reads %s as %s", (to, direction) => {
    expect(
      contractPriceChanges([stream(step(to))]).byContractId.get("stream"),
    ).toEqual({
      contractId: "stream",
      from: 9.99,
      to,
      direction,
      sinceIso: "2026-09-01",
      suggestionIds: [],
    });
  });

  it("does not flag insurance, a paused contract or an updated amount", () => {
    for (const extra of [
      { category: "Insurance", kind: "insurance" as const },
      { status: "paused" as const },
      { lastAmount: 12.99 },
    ]) {
      const rows = [stream(step(12.99), extra)];
      expect(contractPriceChanges(rows).byContractId.size).toBe(0);
    }
  });

  it("does not read top-ups within one month as a new price", () => {
    const topUps = stream([
      ["2026-12-03", 10.4],
      ["2026-12-01", 10.4],
      ["2026-12-01", 10.4],
      ["2026-09-07", 9.99],
    ]);
    expect(contractPriceChanges([topUps]).byContractId.size).toBe(0);
    const everyWeek = stream([
      ["2026-12-15", 10.4],
      ["2026-12-01", 10.4],
      ["2026-11-20", 10.4],
      ["2026-11-02", 10.4],
      ["2026-09-07", 9.99],
    ]);
    expect(contractPriceChanges([everyWeek]).byContractId.size).toBe(0);
  });
});

describe("after the update", () => {
  it("does not offer the former price as its own contract", () => {
    const groups = contractBookingAmountGroups({
      bookings: [
        ...school.evidenceBookings,
        ...schoolAutumn.evidenceBookings,
        ...schoolWinter.evidenceBookings,
      ],
      contractAmount: 450,
      category: school.category,
    });
    expect(groups.find((group) => group.amount === 500)?.outside).toBe(false);
    // A single odd charge can still become its own contract.
    expect(groups.find((group) => group.amount === 525)?.outside).toBe(true);
  });
});
