import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchHouseholdFilterData } from "@/lib/household/household-filter-query-shared";

function jsonResponse(body: unknown, ok = true): Response {
  return { ok, json: async () => body } as Response;
}

describe("fetchHouseholdFilterData", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reads the actor and the members in one round", async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.endsWith("/members")
        ? jsonResponse({ members: [{ userId: "u-2", displayName: "Pat" }] })
        : jsonResponse({ overview: { actorUserId: "u-1", memberCount: 2 } }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchHouseholdFilterData()).resolves.toEqual({
      actorUserId: "u-1",
      members: [{ userId: "u-2", displayName: "Pat" }],
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("fills gaps in the answer with empty values", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({})),
    );
    await expect(fetchHouseholdFilterData()).resolves.toEqual({
      actorUserId: null,
      members: [],
    });
  });

  it("fails when either read fails, so the cache does not keep an empty list", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.endsWith("/members") ? jsonResponse({}, false) : jsonResponse({}),
      ),
    );
    await expect(fetchHouseholdFilterData()).rejects.toThrow();
  });
});
