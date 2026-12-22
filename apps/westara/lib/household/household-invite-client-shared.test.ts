import { describe, expect, it, vi } from "vitest";

import {
  mapHouseholdInviteClientError,
  sendHouseholdInviteClient,
} from "@/lib/household/household-invite-client-shared";

describe("sendHouseholdInviteClient", () => {
  it("rejects empty email before calling the API", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const result = await sendHouseholdInviteClient("   ");
    expect(result).toEqual({
      ok: false,
      error: "Enter your partner's email.",
      field: "email",
    });
    expect(fetchMock).not.toHaveBeenCalled();

    vi.unstubAllGlobals();
  });

  it("maps duplicate and quota errors to calm guidance", () => {
    expect(
      mapHouseholdInviteClientError(
        409,
        "A pending invite already exists for this email.",
      ),
    ).toMatch(/already sent an invite/i);
    expect(mapHouseholdInviteClientError(403, "Feature locked.")).toBe(
      "Feature locked.",
    );
    expect(mapHouseholdInviteClientError(429)).toMatch(/wait a moment/i);
  });

  it("surfaces API errors through the client helper", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 409,
        headers: { get: () => null },
        text: async () =>
          JSON.stringify({
            error: "A pending invite already exists for this email.",
          }),
      }),
    );

    const result = await sendHouseholdInviteClient("partner@example.com");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toMatch(/already sent an invite/i);
    expect(result.status).toBe(409);
    expect(result.field).toBe("email");
    expect(result.requestId).toEqual(expect.any(String));

    vi.unstubAllGlobals();
  });
});
