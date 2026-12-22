import { beforeEach, describe, expect, it, vi } from "vitest";

const queryLegs = vi.hoisted(() => ({
  calls: [] as string[][],
}));

const dbRows = vi.hoisted(() => ({
  rows: [] as Array<{
    fromCurrency: string;
    toCurrency: string;
    rate: string;
    asOfDate: string;
    source: string;
  }>,
}));

vi.mock("drizzle-orm", async () => {
  const actual =
    await vi.importActual<typeof import("drizzle-orm")>("drizzle-orm");
  return {
    ...actual,
    inArray: (column: unknown, values: readonly string[]) => {
      queryLegs.calls.push([...values]);
      return actual.inArray(column as never, values as never);
    },
  };
});

vi.mock("@/lib/captain/fx/fx-service", () => ({
  isFallbackFxRow: (row: { source?: string | null }) =>
    String(row.source ?? "")
      .trim()
      .toLowerCase() === "fallback",
}));

vi.mock("@/lib/db", () => ({
  withServiceDb: async (fn: (db: unknown) => Promise<unknown>) => {
    const chain: Record<string, unknown> = {};
    chain.select = () => chain;
    chain.from = () => chain;
    chain.where = () => chain;
    // biome-ignore lint/suspicious/noThenProperty: thenable query builder fake
    chain.then = (
      resolve: (rows: unknown) => unknown,
      reject?: (err: unknown) => unknown,
    ) => {
      const fromCodes = queryLegs.calls.at(-2) ?? [];
      const toCodes = queryLegs.calls.at(-1) ?? [];
      const rows = dbRows.rows.filter(
        (row) =>
          fromCodes.includes(row.fromCurrency) &&
          toCodes.includes(row.toCurrency),
      );
      return Promise.resolve(rows).then(resolve, reject);
    };
    return fn(chain);
  },
}));

import { loadStoredFxToDisplay } from "@/lib/captain/fx/fx-stored-history";

const AS_OF = "2026-10-09";

function row(
  fromCurrency: string,
  toCurrency: string,
  rate: string,
  source = "ecb",
) {
  return { fromCurrency, toCurrency, rate, asOfDate: AS_OF, source };
}

describe("loadStoredFxToDisplay", () => {
  beforeEach(() => {
    queryLegs.calls = [];
    dbRows.rows = [];
  });

  it("triangulates a non-EUR book through display→EUR and does not invert EUR→display", async () => {
    dbRows.rows = [
      row("USD", "EUR", "0.80"),
      row("GBP", "EUR", "1.15"),
      row("EUR", "GBP", "0.50"),
      row("USD", "GBP", "9.99", "fallback"),
    ];

    const map = await loadStoredFxToDisplay(
      [{ currency: "usd", date: AS_OF }],
      "gbp",
    );

    expect(queryLegs.calls).toHaveLength(2);
    expect([...queryLegs.calls[0]].sort()).toEqual(["EUR", "GBP", "USD"]);
    expect(queryLegs.calls[1]).toEqual(["GBP", "EUR"]);
    expect(map.get("USD:GBP:2026-10-09")).toBeCloseTo(0.8 / 1.15, 8);
    expect(map.get("USD:GBP:2026-10-09")).not.toBeCloseTo(0.8 * 0.5, 8);
  });

  it("keeps an EUR book on the direct pair and does not query display→EUR", async () => {
    dbRows.rows = [
      row("USD", "EUR", "0.80"),
      row("GBP", "EUR", "1.15"),
      row("EUR", "USD", "1.25"),
    ];

    const map = await loadStoredFxToDisplay(
      [
        { currency: "USD", date: AS_OF },
        { currency: "EUR", date: AS_OF },
      ],
      "EUR",
    );

    expect(queryLegs.calls).toHaveLength(2);
    expect(queryLegs.calls[0]).toEqual(["USD"]);
    expect(queryLegs.calls[1]).toEqual(["EUR"]);
    expect(map.get("USD:EUR:2026-10-09")).toBe(0.8);
    expect(map.get("EUR:EUR:2026-10-09")).toBe(1);
  });

  it("skips the database when every quote is already the display currency", async () => {
    dbRows.rows = [row("GBP", "EUR", "1.15")];

    const map = await loadStoredFxToDisplay(
      [{ currency: "GBP", date: AS_OF }],
      "GBP",
    );

    expect(queryLegs.calls).toHaveLength(0);
    expect(map.size).toBe(0);
  });
});
