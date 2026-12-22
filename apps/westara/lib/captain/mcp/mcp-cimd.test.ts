import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const warn = vi.fn();
vi.mock("@/lib/logger", () => ({
  logger: {
    warn: (...args: unknown[]) => warn(...args),
    info: vi.fn(),
    error: vi.fn(),
  },
}));

import {
  MCP_CIMD_CACHE_LIMIT,
  MCP_CIMD_FETCHES_PER_MINUTE,
  MCP_CIMD_MAX_BYTES,
  type McpCimdFetch,
  resetMcpCimdCacheForTests,
  resolveMcpCimdClient,
} from "@/lib/captain/mcp/mcp-cimd";

const CLAUDE = "https://claude.ai/oauth/mcp-oauth-client-metadata";
const claudeDoc = {
  client_id: CLAUDE,
  client_name: "Claude",
  redirect_uris: ["https://claude.ai/api/mcp/auth_callback"],
  grant_types: ["authorization_code", "refresh_token"],
  response_types: ["code"],
  token_endpoint_auth_method: "none",
};

function jsonResponse(
  body: unknown,
  init: { status?: number; headers?: Record<string, string> } = {},
): Response {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status: init.status ?? 200,
    headers: { "content-type": "application/json", ...init.headers },
  });
}

let clock = 1_000_000;
const now = () => clock;

beforeEach(() => {
  resetMcpCimdCacheForTests();
  warn.mockReset();
  clock = 1_000_000;
});

describe("resolveMcpCimdClient", () => {
  it("fetches with GET, no redirects, no credentials, JSON accept", async () => {
    const fetchImpl = vi.fn<McpCimdFetch>(async () => jsonResponse(claudeDoc));
    const result = await resolveMcpCimdClient(CLAUDE, { fetchImpl, now });
    expect(result).toEqual({
      ok: true,
      client: {
        clientId: CLAUDE,
        host: "claude.ai",
        redirectUris: ["https://claude.ai/api/mcp/auth_callback"],
      },
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe(CLAUDE);
    expect(init?.method).toBe("GET");
    expect(init?.redirect).toBe("manual");
    expect(init?.credentials).toBe("omit");
    expect(init?.headers).toEqual({ accept: "application/json" });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("never fetches a rejected client id", async () => {
    const fetchImpl = vi.fn<McpCimdFetch>();
    for (const id of [
      "https://169.254.169.254/latest/meta-data",
      "https://evil.example/client.json",
      "http://claude.ai/oauth/x",
      `${CLAUDE}?x=1`,
    ]) {
      const result = await resolveMcpCimdClient(id, { fetchImpl, now });
      expect(result.ok).toBe(false);
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each([
    [
      "a redirect",
      () =>
        jsonResponse("", {
          status: 302,
          headers: { location: "https://evil.example" },
        }),
      "redirect",
    ],
    ["a non-200", () => jsonResponse(claudeDoc, { status: 404 }), "status"],
    [
      "a wrong content type",
      () =>
        jsonResponse(claudeDoc, { headers: { "content-type": "text/html" } }),
      "content_type",
    ],
    ["invalid JSON", () => jsonResponse("{not json"), "json"],
    [
      "a client_id mismatch",
      () =>
        jsonResponse({ ...claudeDoc, client_id: "https://claude.ai/other" }),
      "client_id_mismatch",
    ],
  ])("fails on %s", async (_label, make, reason) => {
    const fetchImpl = vi.fn<McpCimdFetch>(async () => make());
    const result = await resolveMcpCimdClient(CLAUDE, { fetchImpl, now });
    expect(result).toEqual({ ok: false, reason });
  });

  it("accepts application/*+json", async () => {
    const fetchImpl = vi.fn<McpCimdFetch>(async () =>
      jsonResponse(claudeDoc, {
        headers: {
          "content-type": "application/oauth-client+json; charset=utf-8",
        },
      }),
    );
    expect((await resolveMcpCimdClient(CLAUDE, { fetchImpl, now })).ok).toBe(
      true,
    );
  });

  it("refuses a declared body over 16 KiB without reading it", async () => {
    const fetchImpl = vi.fn<McpCimdFetch>(async () =>
      jsonResponse(claudeDoc, {
        headers: { "content-length": String(MCP_CIMD_MAX_BYTES + 1) },
      }),
    );
    expect(await resolveMcpCimdClient(CLAUDE, { fetchImpl, now })).toEqual({
      ok: false,
      reason: "too_large",
    });
  });

  it("aborts a streamed body once it passes 16 KiB", async () => {
    let pulled = 0;
    const cancel = vi.fn();
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        controller.enqueue(new Uint8Array(4096).fill(32));
        if (pulled > 100) controller.close();
      },
      cancel,
    });
    const fetchImpl = vi.fn<McpCimdFetch>(
      async () =>
        new Response(stream, {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    expect(await resolveMcpCimdClient(CLAUDE, { fetchImpl, now })).toEqual({
      ok: false,
      reason: "too_large",
    });
    expect(pulled).toBeLessThan(10);
    expect(cancel).toHaveBeenCalled();
  });

  it("maps a timeout and a network error", async () => {
    const timeout = vi.fn<McpCimdFetch>(async () => {
      throw new DOMException("timed out", "TimeoutError");
    });
    expect(
      await resolveMcpCimdClient(CLAUDE, { fetchImpl: timeout, now }),
    ).toEqual({ ok: false, reason: "timeout" });
    resetMcpCimdCacheForTests();
    const network = vi.fn<McpCimdFetch>(async () => {
      throw new TypeError("fetch failed");
    });
    expect(
      await resolveMcpCimdClient(CLAUDE, { fetchImpl: network, now }),
    ).toEqual({ ok: false, reason: "network" });
  });

  it("logs the reason and host, never the body", async () => {
    const fetchImpl = vi.fn<McpCimdFetch>(async () =>
      jsonResponse({
        ...claudeDoc,
        client_id: "https://claude.ai/secret-path",
      }),
    );
    await resolveMcpCimdClient(CLAUDE, { fetchImpl, now });
    expect(warn).toHaveBeenCalledWith("mcp.cimd.document_rejected", {
      host: "claude.ai",
      reason: "client_id_mismatch",
    });
    expect(JSON.stringify(warn.mock.calls)).not.toContain("secret-path");
  });

  it("caches a good document for the clamped max-age", async () => {
    const fetchImpl = vi.fn<McpCimdFetch>(async () =>
      jsonResponse(claudeDoc, {
        headers: { "cache-control": "public, max-age=300" },
      }),
    );
    await resolveMcpCimdClient(CLAUDE, { fetchImpl, now });
    clock += 4 * 60_000;
    await resolveMcpCimdClient(CLAUDE, { fetchImpl, now });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    clock += 2 * 60_000;
    await resolveMcpCimdClient(CLAUDE, { fetchImpl, now });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("caches a failure for 60 s", async () => {
    const fetchImpl = vi.fn<McpCimdFetch>(async () =>
      jsonResponse(claudeDoc, { status: 500 }),
    );
    await resolveMcpCimdClient(CLAUDE, { fetchImpl, now });
    clock += 59_000;
    await resolveMcpCimdClient(CLAUDE, { fetchImpl, now });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    clock += 2_000;
    await resolveMcpCimdClient(CLAUDE, { fetchImpl, now });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("shares one fetch between concurrent requests", async () => {
    let release: (value: Response) => void = () => undefined;
    const fetchImpl = vi.fn<McpCimdFetch>(
      () =>
        new Promise<Response>((resolve) => {
          release = resolve;
        }),
    );
    const pending = Array.from({ length: 10 }, () =>
      resolveMcpCimdClient(CLAUDE, { fetchImpl, now }),
    );
    release(jsonResponse(claudeDoc));
    const results = await Promise.all(pending);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("limits uncached fetches per minute; cache hits stay free", async () => {
    const fetchImpl = vi.fn<McpCimdFetch>(async (url) =>
      jsonResponse({ ...claudeDoc, client_id: url }),
    );
    await resolveMcpCimdClient(CLAUDE, { fetchImpl, now });
    for (let i = 1; i < MCP_CIMD_FETCHES_PER_MINUTE; i++) {
      await resolveMcpCimdClient(`https://claude.ai/x${i}`, { fetchImpl, now });
    }
    const limited = await resolveMcpCimdClient("https://claude.ai/one-more", {
      fetchImpl,
      now,
    });
    expect(limited).toEqual({ ok: false, reason: "rate_limited" });
    expect((await resolveMcpCimdClient(CLAUDE, { fetchImpl, now })).ok).toBe(
      true,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(MCP_CIMD_FETCHES_PER_MINUTE);
    clock += 61_000;
    expect(
      (
        await resolveMcpCimdClient("https://claude.ai/one-more", {
          fetchImpl,
          now,
        })
      ).ok,
    ).toBe(true);
  });

  it("evicts the oldest entry past the cache limit", async () => {
    const fetchImpl = vi.fn<McpCimdFetch>(async (url) =>
      jsonResponse({ ...claudeDoc, client_id: url }),
    );
    for (let i = 0; i <= MCP_CIMD_CACHE_LIMIT; i++) {
      // Spread fetches over minutes so the rate limit does not interfere.
      clock += 3_000;
      await resolveMcpCimdClient(`https://claude.ai/c${i}`, { fetchImpl, now });
    }
    const calls = fetchImpl.mock.calls.length;
    clock += 3_000;
    await resolveMcpCimdClient("https://claude.ai/c1", { fetchImpl, now });
    expect(fetchImpl.mock.calls.length).toBe(calls);
    clock += 3_000;
    await resolveMcpCimdClient("https://claude.ai/c0", { fetchImpl, now });
    expect(fetchImpl.mock.calls.length).toBe(calls + 1);
  });
});
