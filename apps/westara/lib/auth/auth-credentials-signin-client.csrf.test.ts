import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  getOrFetchCsrfToken,
  invalidateCachedCsrfToken,
  warmCredentialsCsrf,
} from "@/lib/auth/auth-credentials-signin-client";

describe("credentials CSRF token cache", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    invalidateCachedCsrfToken();
    fetchMock.mockReset();
    vi.stubGlobal("window", { location: { origin: "http://localhost:3003" } });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    invalidateCachedCsrfToken();
    vi.unstubAllGlobals();
  });

  it("reuses the warmed CSRF token without making a second GET /api/auth/csrf", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ csrfToken: "tok-warm-1" }),
    });

    warmCredentialsCsrf();
    const first = await getOrFetchCsrfToken();
    const second = await getOrFetchCsrfToken();

    expect(first).toBe("tok-warm-1");
    expect(second).toBe("tok-warm-1");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("fetches a fresh token when fresh: true is requested (CSRF retry)", async () => {
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ csrfToken: "tok-1" }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ csrfToken: "tok-2" }),
      });

    expect(await getOrFetchCsrfToken()).toBe("tok-1");
    expect(await getOrFetchCsrfToken({ fresh: true })).toBe("tok-2");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
