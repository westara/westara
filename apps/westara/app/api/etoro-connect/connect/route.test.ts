import { beforeEach, describe, expect, it, vi } from "vitest";

const getApiUserId = vi.hoisted(() => vi.fn());
const consumeUserRateLimit = vi.hoisted(() => vi.fn());
const validateReadKey = vi.hoisted(() => vi.fn());
const connectEtoro = vi.hoisted(() => vi.fn());
const syncEtoroConnection = vi.hoisted(() => vi.fn());
const assertCanWriteCaptainData = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));

vi.mock("@/lib/auth/session", () => ({
  getApiUserId: () => getApiUserId(),
}));

vi.mock("@/lib/rate-limit", () => ({
  consumeUserRateLimit: (...args: unknown[]) => consumeUserRateLimit(...args),
}));

vi.mock("@/lib/household/write-access", () => ({
  assertCanWriteCaptainData: (...args: unknown[]) =>
    assertCanWriteCaptainData(...args),
}));

vi.mock("@/lib/captain/etoro-connect/etoro-connect-service", () => ({
  validateReadKey: (...args: unknown[]) => validateReadKey(...args),
  connectEtoro: (...args: unknown[]) => connectEtoro(...args),
}));

vi.mock("@/lib/captain/etoro-connect/etoro-connect-sync", () => ({
  syncEtoroConnection: (...args: unknown[]) => syncEtoroConnection(...args),
  markEtoroConnectSyncError: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}));

import { POST } from "./route";

describe("POST /api/etoro-connect/connect", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getApiUserId.mockResolvedValue("user_1");
    consumeUserRateLimit.mockResolvedValue(undefined);
    assertCanWriteCaptainData.mockResolvedValue(undefined);
  });

  it("allows previewOnly validation without a pre-existing depot accountId", async () => {
    validateReadKey.mockResolvedValue({
      username: "captain",
      cidLast4: "4242",
      realCidMasked: "••••4242",
    });

    const res = await POST(
      new Request("https://app.example.test/api/etoro-connect/connect", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          apiKey: "pub_12345678",
          userKey: "priv_12345678",
          previewOnly: true,
        }),
      }),
    );

    expect(res.status).toBe(200);
    expect(validateReadKey).toHaveBeenCalledWith({
      apiKey: "pub_12345678",
      userKey: "priv_12345678",
    });
    expect(connectEtoro).not.toHaveBeenCalled();
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.preview).toEqual({
      username: "captain",
      cidLast4: "4242",
      realCidMasked: "••••4242",
    });
  });

  it("still rejects non-preview connect requests without an accountId", async () => {
    const res = await POST(
      new Request("https://app.example.test/api/etoro-connect/connect", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          apiKey: "pub_12345678",
          userKey: "priv_12345678",
        }),
      }),
    );

    expect(res.status).toBe(400);
    expect(connectEtoro).not.toHaveBeenCalled();
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.code).toBe("VALIDATION_ERROR");
  });
});
