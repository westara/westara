import { beforeEach, describe, expect, it, vi } from "vitest";

const getApiUserId = vi.hoisted(() => vi.fn());
const consumeUserRateLimit = vi.hoisted(() => vi.fn());
const validateFlexToken = vi.hoisted(() => vi.fn());
const connectIbkr = vi.hoisted(() => vi.fn());
const syncIbkrConnection = vi.hoisted(() => vi.fn());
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

vi.mock("@/lib/captain/ibkr-connect/ibkr-connect-service", () => ({
  validateFlexToken: (...args: unknown[]) => validateFlexToken(...args),
  connectIbkr: (...args: unknown[]) => connectIbkr(...args),
}));

vi.mock("@/lib/captain/ibkr-connect/ibkr-connect-sync", () => ({
  syncIbkrConnection: (...args: unknown[]) => syncIbkrConnection(...args),
  markIbkrConnectSyncError: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}));

import { POST } from "./route";

describe("POST /api/ibkr-connect/connect", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getApiUserId.mockResolvedValue("user_1");
    consumeUserRateLimit.mockResolvedValue(undefined);
    assertCanWriteCaptainData.mockResolvedValue(undefined);
  });

  it("allows previewOnly Flex validation without a pre-existing depot accountId", async () => {
    validateFlexToken.mockResolvedValue({
      accountLast4: "9876",
      ibkrAccountIdMasked: "U••••9876",
      queryId: "123456",
    });

    const res = await POST(
      new Request("https://app.example.test/api/ibkr-connect/connect", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          token: "flex_12345678",
          queryId: "123456",
          previewOnly: true,
        }),
      }),
    );

    expect(res.status).toBe(200);
    expect(validateFlexToken).toHaveBeenCalledWith({
      token: "flex_12345678",
      queryId: "123456",
    });
    expect(connectIbkr).not.toHaveBeenCalled();
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.preview).toEqual({
      accountLast4: "9876",
      ibkrAccountIdMasked: "U••••9876",
      queryId: "123456",
    });
  });

  it("still rejects non-preview connect requests without an accountId", async () => {
    const res = await POST(
      new Request("https://app.example.test/api/ibkr-connect/connect", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          token: "flex_12345678",
          queryId: "123456",
        }),
      }),
    );

    expect(res.status).toBe(400);
    expect(connectIbkr).not.toHaveBeenCalled();
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.code).toBe("VALIDATION_ERROR");
  });
});
