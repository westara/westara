import { afterEach, describe, expect, it, vi } from "vitest";

import {
  applyBudgetRulesBulkClient,
  applyBudgetRuleToPastClient,
  fetchBudgetRules,
} from "@/lib/captain/budget/budget-rules-client-shared";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("fetchBudgetRules", () => {
  it("returns rows on success", async () => {
    const row = {
      id: "r1",
      payeeContains: "REWE",
      category: "Groceries",
      flow: "expense" as const,
      priority: 1,
      amountMin: null,
      amountMax: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ rows: [row] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    await expect(fetchBudgetRules()).resolves.toEqual([row]);
    expect(fetch).toHaveBeenCalled();
    const [url, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0] ?? [];
    expect(url).toBe("/api/budget/rules");
    expect(init?.cache).toBe("no-store");
  });

  it("throws when the response is not ok", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    await expect(fetchBudgetRules()).rejects.toThrow("Unauthorized");
  });
});

describe("applyBudgetRuleToPastClient", () => {
  it("POSTs without body when no transactionIds", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ updated: 3, matched: 3, changes: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(applyBudgetRuleToPastClient("rule-1")).resolves.toEqual({
      updated: 3,
      matched: 3,
      changes: [],
    });
    expect(fetchMock).toHaveBeenCalled();
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/budget/rules/rule-1/apply");
    expect(init?.method).toBe("POST");
  });

  it("POSTs transactionIds when provided", async () => {
    const ids = [
      "11111111-1111-1111-1111-111111111111",
      "22222222-2222-2222-2222-222222222222",
    ];
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ updated: 2, matched: 2, changes: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      applyBudgetRuleToPastClient("rule-1", { transactionIds: ids }),
    ).resolves.toMatchObject({ updated: 2, matched: 2 });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/budget/rules/rule-1/apply");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ transactionIds: ids });
  });

  it("POSTs fromDate and toDate when provided", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ updated: 1, matched: 1, changes: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      applyBudgetRuleToPastClient("rule-1", {
        fromDate: "2026-08-01",
        toDate: "2026-08-31",
      }),
    ).resolves.toMatchObject({ updated: 1, matched: 1 });
    const [, init] = fetchMock.mock.calls[0] ?? [];
    expect(JSON.parse(String(init?.body))).toEqual({
      fromDate: "2026-08-01",
      toDate: "2026-08-31",
    });
  });
});

describe("applyBudgetRulesBulkClient", () => {
  it("returns bulk apply payload", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            updated: 5,
            matched: 5,
            skipped: 1,
            byRule: [{ ruleId: "r1", count: 5 }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    await expect(
      applyBudgetRulesBulkClient({
        ruleIds: ["r1"],
        dryRun: false,
      } as never),
    ).resolves.toMatchObject({
      updated: 5,
      matched: 5,
      skipped: 1,
    });
  });
});
