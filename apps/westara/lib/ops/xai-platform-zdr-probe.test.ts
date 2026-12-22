import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { assertNoXaiSecretsInPayload } from "@/lib/ops/xai-platform-team-shared";
import { probeXaiZeroDataRetentionHeader } from "@/lib/ops/xai-platform-zdr-probe";
import { presentXaiZdrProbe } from "@/lib/ops/xai-platform-zdr-probe-shared";

function mockFetch(init: { status: number; headers?: Record<string, string> }) {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(JSON.stringify({ data: [] }), {
          status: init.status,
          headers: init.headers ?? {},
        }),
    ),
  );
}

describe("probeXaiZeroDataRetentionHeader", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reports ZDR on when header is true (case-insensitive)", async () => {
    mockFetch({ status: 200, headers: { "x-zero-data-retention": "TRUE" } });
    const result = await probeXaiZeroDataRetentionHeader(
      "xai-test-key-not-real-000000",
    );
    expect(result.ok).toBe(true);
    expect(result.headerPresent).toBe(true);
    assertNoXaiSecretsInPayload(result);
    expect(JSON.stringify(result)).not.toContain("xai-test");
  });

  it("reports not ok when header is false", async () => {
    mockFetch({ status: 200, headers: { "x-zero-data-retention": "false" } });
    const result = await probeXaiZeroDataRetentionHeader("xai-test-key");
    expect(result.ok).toBe(false);
    expect(result.headerPresent).toBe(false);
  });

  it("reports not ok when header is missing on 2xx", async () => {
    mockFetch({ status: 200 });
    const result = await probeXaiZeroDataRetentionHeader("xai-test-key");
    expect(result.ok).toBe(false);
    expect(result.headerPresent).toBe(null);
    expect(result.message).toBe(
      "x-zero-data-retention was not on this response",
    );
  });

  it("presents a green ZDR-on state only when the header is true", () => {
    expect(
      presentXaiZdrProbe({
        ok: true,
        headerPresent: true,
        httpStatus: 200,
        message: null,
      }),
    ).toEqual({
      tone: "ok",
      label: "ZDR on",
      detail: "x-zero-data-retention is true. HTTP 200.",
    });
    expect(
      presentXaiZdrProbe({
        ok: false,
        headerPresent: null,
        httpStatus: 200,
        message: "x-zero-data-retention was not on this response",
      }).tone,
    ).toBe("warn");
    expect(
      presentXaiZdrProbe({
        ok: false,
        headerPresent: false,
        httpStatus: 200,
        message: "x-zero-data-retention is false",
      }).label,
    ).toBe("ZDR off");
  });

  it("reports key rejected on 401 and ignores ZDR header on non-2xx", async () => {
    mockFetch({
      status: 401,
      headers: { "x-zero-data-retention": "true" },
    });
    const result = await probeXaiZeroDataRetentionHeader("xai-test-key");
    expect(result.ok).toBe(false);
    expect(result.headerPresent).toBe(null);
    expect(result.message).toBe("Key rejected");
    expect(result.httpStatus).toBe(401);
  });

  it("reports not ok on 5xx without treating header as present", async () => {
    mockFetch({
      status: 503,
      headers: { "x-zero-data-retention": "true" },
    });
    const result = await probeXaiZeroDataRetentionHeader("xai-test-key");
    expect(result.ok).toBe(false);
    expect(result.headerPresent).toBe(null);
    expect(result.httpStatus).toBe(503);
    expect(result.message).toBe("Inference API returned 503");
  });

  it("reports unreachable on network failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("The operation was aborted");
      }),
    );
    const result = await probeXaiZeroDataRetentionHeader("xai-test-key");
    expect(result.ok).toBe(false);
    expect(result.headerPresent).toBe(null);
    expect(result.httpStatus).toBe(null);
    expect(result.message).toContain("aborted");
  });

  it("reports key rejected on 403", async () => {
    mockFetch({ status: 403 });
    const result = await probeXaiZeroDataRetentionHeader("xai-test-key");
    expect(result.ok).toBe(false);
    expect(result.message).toBe("Key rejected");
    expect(result.httpStatus).toBe(403);
  });

  it("returns not configured when key missing", async () => {
    const result = await probeXaiZeroDataRetentionHeader("");
    expect(result.ok).toBe(false);
    expect(result.headerPresent).toBeNull();
  });
});
