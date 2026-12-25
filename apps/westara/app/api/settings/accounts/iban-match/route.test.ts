import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/auth/session", () => ({
  getApiUserId: vi.fn(async () => "user-1"),
}));

vi.mock("@/lib/captain/accounts/accounts-iban-match", () => ({
  findFullIbanMatchAccountIds: vi.fn(async () => ["acct-giro"]),
}));

vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { getApiUserId } from "@/lib/auth/session";
import { findFullIbanMatchAccountIds } from "@/lib/captain/accounts/accounts-iban-match";

import { POST } from "./route";

/** Synthetic DE IBAN with valid mod-97 check digits (made-up bank code). */
function synthIban(accountNumber: string): string {
  const bban = `99901234${accountNumber}`;
  let remainder = 0;
  for (const digit of `${bban}131400`) {
    remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return `DE${String(98 - remainder).padStart(2, "0")}${bban}`;
}
const FILE_IBAN = synthIban("0000135790");

function matchRequest(body: unknown, query = ""): Request {
  return new Request(
    `http://localhost/api/settings/accounts/iban-match${query}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    },
  );
}

describe("POST /api/settings/accounts/iban-match", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns only account ids, scoped like the account list (person filter)", async () => {
    const response = await POST(
      matchRequest({ iban: FILE_IBAN }, "?person=me"),
    );
    expect(response.status).toBe(200);
    const json = (await response.json()) as Record<string, unknown>;
    expect(json).toEqual({ ok: true, accountIds: ["acct-giro"] });
    expect(JSON.stringify(json)).not.toContain(FILE_IBAN);
    expect(findFullIbanMatchAccountIds).toHaveBeenCalledWith(
      "user-1",
      FILE_IBAN,
      expect.objectContaining({ kind: expect.any(String) }),
    );
  });

  it("401 without a session, before any lookup", async () => {
    vi.mocked(getApiUserId).mockResolvedValueOnce(null);
    const response = await POST(matchRequest({ iban: FILE_IBAN }));
    expect(response.status).toBe(401);
    expect(findFullIbanMatchAccountIds).not.toHaveBeenCalled();
  });

  it("an invalid or last-4-only IBAN matches nothing, without a lookup", async () => {
    const response = await POST(matchRequest({ iban: "5790" }));
    expect(await response.json()).toEqual({ ok: true, accountIds: [] });
    expect(findFullIbanMatchAccountIds).not.toHaveBeenCalled();
  });

  it("400 on a bad body", async () => {
    const response = await POST(matchRequest({ iban: 42, extra: true }));
    expect(response.status).toBe(400);
    expect(findFullIbanMatchAccountIds).not.toHaveBeenCalled();
  });
});
