import { describe, expect, it } from "vitest";

import {
  type ContractLinkTarget,
  linkDebitsByRhythm,
} from "@/lib/captain/contracts/contracts-link-rhythm-shared";

type Charge = [date: string, amount: number, payee?: string];

function contract(
  id: string,
  payee: string,
  charges: Charge[],
  extra: Partial<ContractLinkTarget> = {},
): ContractLinkTarget {
  return {
    id,
    status: "active",
    displayName: payee,
    category: "Donations",
    kind: null,
    cadence: "monthly",
    lastAmount: charges[0]?.[1] ?? null,
    linked: charges.map(([date, amount, text]) => ({
      date,
      amount,
      payee: text ?? payee,
    })),
    ...extra,
  };
}

/** Linked debits as "contract: days"; each booking's id is its day. */
function link(contracts: ContractLinkTarget[], payee: string, open: Charge[]) {
  const links = linkDebitsByRhythm({
    contracts,
    bookings: open.map(([date, amount, text]) => ({
      id: date,
      date,
      amount,
      payee: text ?? payee,
      flow: "expense",
      category: "Donations",
      transferPairId: null,
    })),
  });
  return Object.fromEntries([...links].map(([id, days]) => [id, days.sort()]));
}

const AID = "Vitest Aid";
const first = contract("first", AID, [
  ["2026-09-01", 30, `${AID}\nPID 000111222`],
  ["2026-08-03", 30],
  ["2026-07-01", 30],
]);
const mid = contract("mid", AID, [
  ["2026-09-15", 30, `${AID}\nPID 000333444`],
  ["2026-08-17", 30],
  ["2026-07-15", 30],
]);

describe("two contracts with one payee and price", () => {
  it("links each debit to the contract that was due", () => {
    expect(
      link([first, mid], AID, [
        ["2026-12-15", 30],
        ["2026-12-01", 30],
        ["2026-11-16", 30],
        ["2026-11-02", 30],
        ["2026-10-15", 30],
        ["2026-10-01", 30],
      ]),
    ).toEqual({
      first: ["2026-10-01", "2026-11-02", "2026-12-01"],
      mid: ["2026-10-15", "2026-11-16", "2026-12-15"],
    });
  });

  it("leaves a debit that fits neither, or both", () => {
    expect(link([first, mid], AID, [["2026-10-08", 30]])).toEqual({});
    const twin = { ...first, id: "twin" };
    expect(link([first, twin], AID, [["2026-10-01", 30]])).toEqual({});
  });

  it("trusts a reference over the day", () => {
    const other = `${AID}\nPID 000333444`;
    expect(link([first, mid], AID, [["2026-10-01", 30, other]])).toEqual({});
    expect(link([first, mid], AID, [["2026-10-15", 30, other]])).toEqual({
      mid: ["2026-10-15"],
    });
  });

  it("does not fill a month twice", () => {
    expect(link([first, mid], AID, [["2026-09-03", 30]])).toEqual({});
    expect(
      link([first, mid], AID, [
        ["2026-10-01", 30],
        ["2026-10-02", 30],
      ]),
    ).toEqual({});
  });
});

describe("one payee under two spellings", () => {
  const tram = contract("tram", "Vitest Verkehr mbH (VV)", [
    ["2026-11-09", 33.8],
    ["2026-05-05", 33.8],
    ["2026-04-07", 33.8],
  ]);

  it("links the months in between", () => {
    expect(
      link([tram], "Vitest Verkehr mbH", [
        ["2026-10-05", 33.8],
        ["2026-09-08", 33.8],
        ["2026-06-05", 33.8],
      ]),
    ).toEqual({ tram: ["2026-06-05", "2026-09-08", "2026-10-05"] });
  });

  it("needs the price and the rhythm", () => {
    expect(link([tram], "Vitest Verkehr mbH", [["2026-10-05", 60]])).toEqual(
      {},
    );
    expect(link([tram], "Vitest Verkehr mbH", [["2026-10-20", 33.8]])).toEqual(
      {},
    );
    expect(link([tram], "Vitest Verkehr AB", [["2026-10-05", 33.8]])).toEqual(
      {},
    );
  });
});

describe("a payee that bills by usage", () => {
  const HOST = "VITEST.HOST";
  const usage: Charge[] = [
    ["2026-10-05", 33.53],
    ["2026-09-03", 33.89],
    ["2026-08-04", 9.91],
  ];
  const later: Charge[] = [
    ["2026-12-03", 18.22],
    ["2026-11-03", 20.65],
  ];

  it("links the monthly debit whatever the amount", () => {
    expect(link([contract("host", HOST, usage)], HOST, later)).toEqual({
      host: ["2026-11-03", "2026-12-03"],
    });
  });

  it("does not take a new price, a purchase or a much larger sum", () => {
    // 500 to 450 is a price change: the captain is asked about it.
    const fixed = contract("fixed", HOST, [
      ["2026-10-05", 500],
      ["2026-09-03", 500],
      ["2026-08-04", 525],
    ]);
    expect(link([fixed], HOST, [["2026-11-03", 450]])).toEqual({});
    const host = contract("host", HOST, usage);
    expect(link([host], HOST, [["2026-11-17", 20]])).toEqual({});
    expect(link([host], HOST, [["2026-11-03", 212]])).toEqual({});
  });

  it("does not read top-ups as a rhythm", () => {
    const topUps = contract("host", HOST, [
      ["2026-10-05", 40],
      ["2026-09-20", 10],
      ["2026-09-03", 20],
    ]);
    expect(link([topUps], HOST, later)).toEqual({});
  });
});

describe("what is never linked", () => {
  const open: Charge[] = [["2026-10-01", 30]];

  it("keeps to active contracts with a rhythm", () => {
    for (const extra of [
      { status: "paused" },
      { status: "suggested" },
      { cadence: "irregular" },
      { linked: [] },
    ] as Partial<ContractLinkTarget>[]) {
      expect(link([{ ...first, ...extra }], AID, open)).toEqual({});
    }
    // A suggestion that fits as well makes it unclear.
    const suggestion = { ...first, id: "s", status: "suggested" as const };
    expect(link([first, suggestion], AID, open)).toEqual({});
  });

  it("skips own transfers and income", () => {
    const base = {
      id: "x",
      date: "2026-10-01",
      amount: 30,
      payee: AID,
      flow: "expense" as const,
      category: "Donations",
      transferPairId: null,
    };
    const count = (change: object) =>
      linkDebitsByRhythm({
        contracts: [first],
        bookings: [{ ...base, ...change }],
      }).size;
    expect(count({})).toBe(1);
    expect(count({ transferPairId: "pair" })).toBe(0);
    expect(count({ category: "Account transfer" })).toBe(0);
    expect(count({ flow: "income" })).toBe(0);
  });
});
