import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const warn = vi.hoisted(() => vi.fn());
const deleteByTag = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("@/lib/logger", () => ({ logger: { warn } }));
vi.mock("@vercel/functions", () => ({ dangerouslyDeleteByTag: deleteByTag }));
vi.mock("@/lib/ops/legal-posture", () => ({
  resolveLegalMarketingOrigin: () => "https://www.example.test",
}));

const { purgeLegalOperatorCaches } = await import("./legal-operator-purge");

const SECRET = "test-hook-secret-value";

describe("purgeLegalOperatorCaches", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    warn.mockReset();
    deleteByTag.mockReset();
    deleteByTag.mockResolvedValue(undefined);
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("LEGAL_OPERATOR_HOOK_SECRET", SECRET);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("deletes the CDN tag and calls the marketing hook with the bearer secret", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));
    const result = await purgeLegalOperatorCaches();
    expect(result).toEqual({ cdn: "ok", marketing: "ok" });
    expect(deleteByTag).toHaveBeenCalledWith("legal-operator");

    const [hookUrl, hookInit] = fetchMock.mock.calls[0] as [
      string,
      RequestInit,
    ];
    expect(hookUrl).toBe(
      "https://www.example.test/api/revalidate/legal-operator",
    );
    expect((hookInit.headers as Record<string, string>).Authorization).toBe(
      `Bearer ${SECRET}`,
    );
  });

  it("logs a failed purge, never throws, and never logs a secret", async () => {
    deleteByTag.mockRejectedValue(new Error("not on vercel"));
    fetchMock.mockRejectedValueOnce(new Error("network down"));
    const result = await purgeLegalOperatorCaches();
    expect(result).toEqual({ cdn: "failed", marketing: "failed" });
    expect(warn).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(warn.mock.calls)).not.toContain(SECRET);
  });

  it("skips the marketing hook without a secret but still deletes the CDN tag", async () => {
    vi.stubEnv("LEGAL_OPERATOR_HOOK_SECRET", "");
    const result = await purgeLegalOperatorCaches();
    expect(result).toEqual({ cdn: "ok", marketing: "skipped" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
