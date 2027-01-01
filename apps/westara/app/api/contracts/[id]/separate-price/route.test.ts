import { beforeEach, describe, expect, it, vi } from "vitest";

import { DomainError } from "@/lib/api/domain-error-shared";

const { getApiUserId, separateContractPrice, assertCanWrite } = vi.hoisted(
  () => ({
    getApiUserId: vi.fn(),
    separateContractPrice: vi.fn(),
    assertCanWrite: vi.fn(),
  }),
);

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ getApiUserId }));
vi.mock("@/lib/captain/contracts/contracts", () => ({
  separateContractPrice,
}));
vi.mock("@/lib/household/write-access", () => ({
  assertCanWriteCaptainData: assertCanWrite,
  mapHouseholdWriteError: () => null,
}));

import { POST } from "@/app/api/contracts/[id]/separate-price/route";

const ID = "6f1c2b1e-7f0b-4c55-9a55-0d8f3f4a1b01";
const NEXT = "6f1c2b1e-7f0b-4c55-9a55-0d8f3f4a1b02";
const seen = { amount: 450, suggestionIds: [NEXT] };
const post = (body: unknown, query = "") =>
  POST(
    new Request(`http://localhost/api/contracts/${ID}/separate-price${query}`, {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: ID }) },
  );

describe("POST /api/contracts/[id]/separate-price", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getApiUserId.mockResolvedValue("user-1");
    separateContractPrice.mockResolvedValue({ id: NEXT });
  });

  it("separates the price it was sent, in the book of the person shown", async () => {
    const res = await post(seen, `?person=${ID}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, row: { id: NEXT } });
    expect(separateContractPrice).toHaveBeenCalledWith("user-1", ID, seen, {
      kind: "person",
      userId: ID,
    });
  });

  it("refuses an answer without a price or its suggestions", async () => {
    for (const body of [
      {},
      { ...seen, amount: 0 },
      { ...seen, suggestionIds: [] },
      { ...seen, suggestionIds: ["all"] },
      "{",
    ]) {
      expect((await post(body)).status).toBe(400);
    }
    expect(separateContractPrice).not.toHaveBeenCalled();
  });

  it("needs a signed-in captain who may write", async () => {
    getApiUserId.mockResolvedValueOnce(null);
    expect((await post(seen)).status).toBe(401);
    assertCanWrite.mockRejectedValueOnce(
      new DomainError("NOT_FOUND", { httpStatus: 404 }),
    );
    expect((await post(seen)).status).toBe(404);
    expect(separateContractPrice).not.toHaveBeenCalled();
  });

  it("says when the change was answered in the meantime", async () => {
    separateContractPrice.mockRejectedValue(
      new DomainError("INVALID_STATUS", { httpStatus: 409 }),
    );
    expect((await post(seen)).status).toBe(409);
  });
});
