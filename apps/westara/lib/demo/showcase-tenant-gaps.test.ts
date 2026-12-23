import { describe, expect, it } from "vitest";

import { SHOWCASE } from "./showcase-tenant-config";
import type { ShowcaseGapFacts } from "./showcase-tenant-gaps";
import {
  applyShowcaseFeedCache,
  evaluateShowcaseGaps,
  showcaseGapFactsFromPlan,
} from "./showcase-tenant-gaps";
import { buildShowcasePlan } from "./showcase-tenant-plan";

const NOW = new Date("2026-11-03T12:00:00.000Z");
const LATER = new Date("2027-01-15T12:00:00.000Z");

function gaps(now: Date) {
  const plan = buildShowcasePlan(now);
  return {
    plan,
    lines: evaluateShowcaseGaps(showcaseGapFactsFromPlan(plan, now)),
  };
}

function line(lines: ReturnType<typeof evaluateShowcaseGaps>, rule: string) {
  const found = lines.find((row) => row.rule === rule);
  if (!found) throw new Error(`missing ${rule}`);
  return found;
}

describe("showcase date horizon", () => {
  const { plan, lines } = gaps(NOW);

  it("keeps the Giro year and the 206k identity", () => {
    const yearNet = (key: string) => {
      const row = plan.accounts.find((account) => account.key === key);
      if (!row || row.openingCents == null || row.endingCents == null) {
        throw new Error(`missing ${key}`);
      }
      return row.endingCents - row.openingCents;
    };
    expect(yearNet("giroJan")).toBe(100_000);
    expect(yearNet("giroLena")).toBe(38_000);
    expect(plan.netWorthCents).toBe(20_600_000);
    expect(plan.savingsRate).toBeGreaterThanOrEqual(0.12);
    expect(plan.savingsRate).toBeLessThanOrEqual(0.2);
  });

  it("posts a current-month grocery and plans the rest of the year", () => {
    expect(
      plan.bookings.some(
        (row) =>
          row.date.startsWith("2026-11") &&
          row.flow === "expense" &&
          row.category === "Groceries",
      ),
    ).toBe(true);
    expect(
      plan.entries.some(
        (row) =>
          row.year === 2026 &&
          row.month === 12 &&
          row.flow === "income" &&
          row.plannedCents > 0,
      ),
    ).toBe(true);
    expect(line(lines, "spend").status).toBe("PASS");
    expect(line(lines, "budget-months").status).toBe("PASS");
  });

  it("fills January of a later year without moving the historical book", () => {
    const later = gaps(LATER);
    expect(
      later.plan.bookings.some(
        (row) => row.date.startsWith("2027-01") && row.category === "Groceries",
      ),
    ).toBe(true);
    expect(
      later.plan.logbook.some(
        (row) => row.symbol === "SAP" && row.transactionType === "sell",
      ) &&
        later.plan.logbook.find(
          (row) => row.symbol === "SAP" && row.transactionType === "sell",
        )?.date,
    ).toBe("2026-04-16");
    expect(later.lines.filter((row) => row.status === "FAIL")).toEqual([]);
    expect(later.plan.netWorthCents).toBe(SHOWCASE.netWorthEur * 100);
  });
});

describe("showcase gap checks", () => {
  const { plan, lines } = gaps(NOW);
  const facts = showcaseGapFactsFromPlan(plan, NOW);

  it("passes spend, chat, credits, import, budget, prices, and wallet", () => {
    expect(lines.filter((row) => row.status === "FAIL")).toEqual([]);
    expect(line(lines, "chat").detail).toMatch(/messages=[1-9]/);
    expect(line(lines, "credits").detail).toMatch(/remaining=[1-9]/);
    expect(line(lines, "import-history").detail).toContain(
      "Umsatz_2026-12_DKB.csv",
    );
    expect(line(lines, "prices").detail).toBe("stale=0 unresolved=0");
    expect(line(lines, "wallet").detail).toMatch(/min_cents=\d+/);
  });

  it("keeps the wallet deposit ahead of the October spends", () => {
    const october = plan.bookings
      .filter(
        (row) => row.accountKey === "wallet" && row.date.startsWith("2026-10"),
      )
      .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
    expect(october[0]?.date).toBe("2026-10-01");
    expect(october[0]?.flow).toBe("income");
    expect(line(lines, "wallet").status).toBe("PASS");
  });

  it("fails when Ausgaben rows are cleared imports", () => {
    const hidden: ShowcaseGapFacts = {
      ...facts,
      spend: facts.spend.map((row) => ({
        ...row,
        cleared: true,
        importHash: "showcase:hidden",
      })),
    };
    expect(line(evaluateShowcaseGaps(hidden), "spend").status).toBe("FAIL");
  });

  it("fails when the saved chat has no messages", () => {
    const empty: ShowcaseGapFacts = {
      ...facts,
      chat: facts.chat.map((row) => ({ ...row, messageCount: 0 })),
    };
    expect(line(evaluateShowcaseGaps(empty), "chat").status).toBe("FAIL");
  });

  it("fails when credits are unused or exhausted", () => {
    const unused: ShowcaseGapFacts = { ...facts, credits: [] };
    expect(line(evaluateShowcaseGaps(unused), "credits").status).toBe("FAIL");
    const exhausted: ShowcaseGapFacts = {
      ...facts,
      credits: facts.credits.map((row) => ({
        ...row,
        metadata: { billedCredits: facts.creditLimit },
      })),
    };
    expect(line(evaluateShowcaseGaps(exhausted), "credits").status).toBe(
      "FAIL",
    );
  });

  it("fails when the import history is empty", () => {
    const none: ShowcaseGapFacts = { ...facts, imports: [] };
    expect(line(evaluateShowcaseGaps(none), "import-history").status).toBe(
      "FAIL",
    );
  });

  it("fails when marks are older than the fresh window", () => {
    const stale: ShowcaseGapFacts = {
      ...facts,
      feed: facts.feed.map((row) => ({
        ...row,
        priceUpdatedAt: "2026-10-31T12:00:00.000Z",
      })),
    };
    expect(line(evaluateShowcaseGaps(stale), "prices").status).toBe("FAIL");
  });

  it("passes prices when price_cache is fresh and the holding stamp is old", () => {
    const staleFeed = facts.feed.map((row) => ({
      ...row,
      priceUpdatedAt: "2026-10-31T12:00:00.000Z",
    }));
    const cached = applyShowcaseFeedCache(
      staleFeed,
      staleFeed.map((row) => ({
        symbol: row.pricingTicker || row.symbol,
        assetClass: row.assetClass,
        fetchedAt: "2026-11-03T11:50:00.000Z",
        price: row.lastPrice,
        currency: "EUR",
        source:
          row.assetClass === "bitcoin" ? "coingecko:bitcoin" : "yfinance_fx",
      })),
    );
    expect(
      line(evaluateShowcaseGaps({ ...facts, feed: cached }), "prices").detail,
    ).toBe("stale=0 unresolved=0");
  });

  it("fails when a wallet spend posts before the deposit", () => {
    const early: ShowcaseGapFacts = {
      ...facts,
      wallet: {
        openingCents: 1_000,
        endingCents: 1_000,
        rows: [
          {
            id: "spend",
            date: "2026-10-12",
            createdAt: "2026-10-31T12:00:00.000Z",
            flow: "expense",
            cents: 2_000,
            category: "Restaurants",
            cleared: false,
            importHash: null,
            splitRole: null,
          },
          {
            id: "fill",
            date: "2026-10-31",
            createdAt: "2026-10-31T12:00:00.000Z",
            flow: "income",
            cents: 2_000,
            category: "Account transfer",
            cleared: false,
            importHash: null,
            splitRole: null,
          },
        ],
      },
    };
    const failed = line(evaluateShowcaseGaps(early), "wallet");
    expect(failed.status).toBe("FAIL");
    expect(failed.detail).toContain("2026-10-12");
  });
});
