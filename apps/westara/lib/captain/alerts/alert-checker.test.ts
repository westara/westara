import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listActiveAlerts: vi.fn(),
  withUserDb: vi.fn(),
  withOwnerDb: vi.fn(),
  sendAlertEmails: vi.fn(),
  sendDueContractNoticeEmails: vi.fn(),
}));

vi.mock("@/lib/db/cron-queries", () => ({
  listActiveAlerts: mocks.listActiveAlerts,
}));
vi.mock("@/lib/db", () => ({
  withUserDb: mocks.withUserDb,
  withOwnerDb: mocks.withOwnerDb,
}));
vi.mock("@/lib/captain/alerts/alert-email", () => ({
  sendAlertEmails: mocks.sendAlertEmails,
}));
vi.mock("@/lib/captain/contracts/contracts-notice", () => ({
  sendDueContractNoticeEmails: mocks.sendDueContractNoticeEmails,
}));

import { checkAllAlerts } from "@/lib/captain/alerts/alert-checker";

/** Drizzle-like chain: every builder call returns itself; awaiting yields the next queued result. */
function fakeDb(results: unknown[][]) {
  const queue = [...results];
  const queries: string[] = [];
  const chain: Record<string, unknown> = {};
  const proxy: unknown = new Proxy(chain, {
    get(_target, prop) {
      if (prop === "then") {
        const rows = queue.shift() ?? [];
        return (resolve: (value: unknown) => void) => resolve(rows);
      }
      return (..._args: unknown[]) => {
        if (prop === "select" || prop === "update") queries.push(prop);
        return proxy;
      };
    },
  });
  return { db: proxy, queries };
}

function alertRow(
  id: string,
  userId: string,
  alertType: string,
  symbol: string | null,
  threshold: string,
) {
  return { id, userId, symbol, alertType, threshold, lastTriggeredAt: null };
}

describe("checkAllAlerts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.sendAlertEmails.mockImplementation(
      async (_userId: string, email: string | null, list: unknown[]) =>
        email ? list.length : 0,
    );
    mocks.sendDueContractNoticeEmails.mockResolvedValue({ emailed: 0 });
  });

  it("uses one tenant transaction per user and one email lookup", async () => {
    mocks.listActiveAlerts.mockResolvedValue([
      alertRow("a1", "u1", "price_above", "AAPL", "100"),
      alertRow("a2", "u1", "price_below", "MSFT", "50"),
      alertRow("a3", "u1", "aum_change", null, "5"),
      alertRow("a4", "u2", "score_above", "BTC", "70"),
      {
        ...alertRow("a5", "u2", "price_above", "ETH", "1"),
        lastTriggeredAt: new Date(),
      },
    ]);

    const dbs = new Map<string, ReturnType<typeof fakeDb>>([
      [
        "u1",
        fakeDb([
          [{ dayChangePct: "-7" }],
          [
            { symbol: "AAPL", lastPrice: "150" },
            { symbol: "AAPL", lastPrice: "1" },
            { symbol: "MSFT", lastPrice: "60" },
          ],
          [{ id: "a1" }],
          [{ id: "a3" }],
        ]),
      ],
      ["u2", fakeDb([[{ symbol: "BTC", score: "80" }], []])],
    ]);
    mocks.withUserDb.mockImplementation(
      async (userId: string, fn: (db: unknown) => Promise<unknown>) => {
        const entry = dbs.get(userId);
        if (!entry) throw new Error(`unexpected user ${userId}`);
        return fn(entry.db);
      },
    );
    const owner = fakeDb([[{ id: "u1", email: "u1@example.com" }]]);
    mocks.withOwnerDb.mockImplementation(
      async (fn: (db: unknown) => Promise<unknown>) => fn(owner.db),
    );

    const result = await checkAllAlerts();

    expect(mocks.withUserDb).toHaveBeenCalledTimes(2);
    expect(dbs.get("u1")?.queries).toEqual([
      "select",
      "select",
      "update",
      "update",
    ]);
    expect(mocks.withOwnerDb).toHaveBeenCalledTimes(1);
    expect(result.checked).toBe(5);
    expect(result.triggered.map((t) => t.alertId)).toEqual(["a1", "a3"]);
    expect(result.triggered[0]?.observed).toBe(150);
    expect(result.skippedCooldown).toBe(2);
    expect(result.emailsSent).toBe(2);
    expect(mocks.sendAlertEmails).toHaveBeenCalledWith(
      "u1",
      "u1@example.com",
      expect.any(Array),
    );
  });

  it("skips users whose alerts are all cooling down", async () => {
    mocks.listActiveAlerts.mockResolvedValue([
      {
        ...alertRow("a1", "u1", "price_above", "AAPL", "100"),
        lastTriggeredAt: new Date(),
      },
    ]);
    const result = await checkAllAlerts();
    expect(mocks.withUserDb).not.toHaveBeenCalled();
    expect(mocks.withOwnerDb).not.toHaveBeenCalled();
    expect(result.skippedCooldown).toBe(1);
  });
});
