import { beforeEach, describe, expect, it, vi } from "vitest";

const getApiUserId = vi.hoisted(() => vi.fn());
const deleteBudgetTransactionsByIds = vi.hoisted(() => vi.fn());
const assertCanWriteCaptainData = vi.hoisted(() => vi.fn());

vi.mock("@/lib/auth/session", () => ({
  getApiUserId: () => getApiUserId(),
}));
vi.mock("@/lib/auth/api-response", () => ({
  unauthorizedJson: () =>
    Response.json({ error: "Unauthorized" }, { status: 401 }),
}));
vi.mock("@/lib/captain/budget/budget-transactions", () => ({
  deleteBudgetTransactionsByIds: (...args: unknown[]) =>
    deleteBudgetTransactionsByIds(...args),
}));
vi.mock("@/lib/household/write-access", () => ({
  assertCanWriteCaptainData: (...args: unknown[]) =>
    assertCanWriteCaptainData(...args),
  mapHouseholdWriteError: () => null,
}));

import { POST } from "@/app/api/budget/transactions/bulk-delete/route";

// Synthetic ids only.
const ID_A = "00000000-0000-4000-8000-000000000001";
const ID_B = "00000000-0000-4000-8000-000000000002";

function post(body: unknown, query = "") {
  return POST(
    new Request(
      `https://westara.test/api/budget/transactions/bulk-delete${query}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      },
    ),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  getApiUserId.mockResolvedValue("user-1");
  assertCanWriteCaptainData.mockResolvedValue(undefined);
  deleteBudgetTransactionsByIds.mockResolvedValue(2);
});

describe("POST /api/budget/transactions/bulk-delete", () => {
  it("refuses a request without a session and deletes nothing", async () => {
    getApiUserId.mockResolvedValue(null);
    const res = await post({ ids: [ID_A] });
    expect(res.status).toBe(401);
    expect(deleteBudgetTransactionsByIds).not.toHaveBeenCalled();
  });

  it("deletes for the session user only and returns the server count", async () => {
    const res = await post({ ids: [ID_A, ID_B] });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, deleted: 2 });
    expect(assertCanWriteCaptainData).toHaveBeenCalledWith("user-1");
    expect(deleteBudgetTransactionsByIds).toHaveBeenCalledWith(
      "user-1",
      [ID_A, ID_B],
      { kind: "all" },
    );
  });

  it("cannot be pointed at another user: extra keys are rejected", async () => {
    const res = await post({ ids: [ID_A], userId: "user-2" });
    expect(res.status).toBe(400);
    expect(deleteBudgetTransactionsByIds).not.toHaveBeenCalled();
  });

  it("rejects an empty list, non-uuid ids and oversized lists", async () => {
    for (const ids of [
      [],
      ["not-a-uuid"],
      Array.from(
        { length: 1001 },
        (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
      ),
    ]) {
      const res = await post({ ids });
      expect(res.status).toBe(400);
    }
    expect(deleteBudgetTransactionsByIds).not.toHaveBeenCalled();
  });

  it("does not delete when the member may not write household data", async () => {
    assertCanWriteCaptainData.mockRejectedValue(new Error("read only"));
    const res = await post({ ids: [ID_A] });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(deleteBudgetTransactionsByIds).not.toHaveBeenCalled();
  });

  it("reports a failed delete as an error, not as success", async () => {
    deleteBudgetTransactionsByIds.mockRejectedValue(new Error("db down"));
    const res = await post({ ids: [ID_A] });
    expect(res.status).toBeGreaterThanOrEqual(500);
    expect(((await res.json()) as { ok?: boolean }).ok).not.toBe(true);
  });
});
