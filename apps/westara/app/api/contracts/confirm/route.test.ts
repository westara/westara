import { beforeEach, describe, expect, it, vi } from "vitest";

import { DomainError } from "@/lib/api/domain-error-shared";

const { getApiUserId, confirmSuggestedContracts, assertCanWrite } = vi.hoisted(
  () => ({
    getApiUserId: vi.fn(),
    confirmSuggestedContracts: vi.fn(),
    assertCanWrite: vi.fn(),
  }),
);

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ getApiUserId }));
vi.mock("@/lib/captain/contracts/contracts", () => ({
  confirmSuggestedContracts,
}));
vi.mock("@/lib/household/write-access", () => ({
  assertCanWriteCaptainData: assertCanWrite,
  mapHouseholdWriteError: () => null,
}));

import { POST } from "@/app/api/contracts/confirm/route";

const ID = "6f1c2b1e-7f0b-4c55-9a55-0d8f3f4a1b01";
const post = (body: unknown, query = "") =>
  POST(
    new Request(`http://localhost/api/contracts/confirm${query}`, {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

describe("POST /api/contracts/confirm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getApiUserId.mockResolvedValue("user-1");
    confirmSuggestedContracts.mockResolvedValue({ confirmed: 1 });
  });

  it("confirms the ids it was sent, in the book of the person shown", async () => {
    const res = await post({ ids: [ID] }, `?person=${ID}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, confirmed: 1 });
    expect(confirmSuggestedContracts).toHaveBeenCalledWith("user-1", [ID], {
      kind: "person",
      userId: ID,
    });
  });

  it("never confirms without a named list of ids", async () => {
    for (const body of [{}, { ids: [] }, { ids: ["all"] }, "{"]) {
      expect((await post(body)).status).toBe(400);
    }
    expect(confirmSuggestedContracts).not.toHaveBeenCalled();
  });

  it("needs a signed-in captain", async () => {
    getApiUserId.mockResolvedValue(null);
    expect((await post({ ids: [ID] })).status).toBe(401);
    expect(confirmSuggestedContracts).not.toHaveBeenCalled();
  });

  it("says when a suggestion was answered in the meantime", async () => {
    confirmSuggestedContracts.mockRejectedValue(
      new DomainError("INVALID_STATUS", { httpStatus: 409 }),
    );
    expect((await post({ ids: [ID] })).status).toBe(409);
  });
});
