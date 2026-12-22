import { afterEach, describe, expect, it, vi } from "vitest";

import {
  type CaptainFetchError,
  captainFetchJson,
  captainFetchResult,
} from "@/lib/api/captain-fetch-shared";
import { REQUEST_ID_HEADER } from "@/lib/api/request-id-shared";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("captainFetch", () => {
  it("returns data on success and sends request id", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true, rows: [] }), {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          [REQUEST_ID_HEADER]: "srv_1",
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const data = await captainFetchJson<{ ok: boolean }>("/api/budget/rules", {
      requestId: "client_1",
    });
    expect(data).toEqual({ ok: true, rows: [] });
    const headers = fetchMock.mock.calls[0]?.[1]?.headers as Headers;
    expect(headers.get(REQUEST_ID_HEADER)).toBe("client_1");
  });

  it("throws CaptainFetchError with envelope fields", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: "Choose a category",
            code: "INVALID_CATEGORY",
            requestId: "r1",
          }),
          { status: 400, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    await expect(captainFetchJson("/api/x")).rejects.toMatchObject({
      name: "CaptainFetchError",
      status: 400,
      code: "INVALID_CATEGORY",
      requestId: "r1",
    } satisfies Partial<CaptainFetchError>);
  });

  it("captainFetchResult returns ok:false without throw", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: "Nope", code: "X" }), {
          status: 422,
        }),
      ),
    );
    const result = await captainFetchResult("/api/x");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe("X");
    expect(result.error).toBe("Nope");
  });

  it("captainFetchErrorFromResult preserves requestId", async () => {
    const { captainFetchErrorFromResult } = await import(
      "@/lib/api/captain-fetch-shared"
    );
    const err = captainFetchErrorFromResult({
      ok: false,
      status: 500,
      requestId: "req_abc",
      error: "Server blew up",
      body: null,
      raw: null,
    });
    expect(err.requestId).toBe("req_abc");
    expect(err.status).toBe(500);
    expect(err.message).toBe("Server blew up");
  });
});
