import { beforeEach, describe, expect, it, vi } from "vitest";

const getApiUserId = vi.hoisted(() => vi.fn());
const createUpdateSession = vi.hoisted(() => vi.fn());
const reportException = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));

vi.mock("@/lib/auth/session", () => ({
  getApiUserId: () => getApiUserId(),
}));

vi.mock("@/lib/household/write-access", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/household/write-access")>();
  return {
    ...actual,
    assertCanWriteCaptainData: vi.fn(async () => undefined),
  };
});

vi.mock("@/lib/i18n/resolve-locale", () => ({
  resolveRequestLocale: async () => "en",
}));

vi.mock("@/lib/observability/report-exception", () => ({
  reportException,
}));

vi.mock("@/lib/captain/bank-ais/bank-ais-service", () => ({
  startBankAisReauth: async () => {
    const adapter = { createUpdateSession };
    await adapter.createUpdateSession();
  },
}));

import { reportException as reportExceptionSpy } from "@/lib/observability/report-exception";

import { POST } from "./route";

const REQUEST_ID = "req_reauth_402";

function request() {
  return new Request(
    "https://app.example.test/api/bank-ais/connections/conn_1/reauth",
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-request-id": REQUEST_ID,
      },
      body: JSON.stringify({}),
    },
  );
}

describe("POST /api/bank-ais/connections/[id]/reauth", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getApiUserId.mockResolvedValue("user_1");
    createUpdateSession.mockRejectedValue(new Error("BANKSAPI_HTTP_402"));
  });

  it("maps BANKSapi HTTP 402 from createUpdateSession to 503 without Sentry", async () => {
    const res = await POST(request(), {
      params: Promise.resolve({ id: "conn_1" }),
    });

    expect(createUpdateSession).toHaveBeenCalled();
    expect(res.status).toBe(503);
    await expect(res.json()).resolves.toMatchObject({
      code: "VENDOR_PAYMENT_REQUIRED",
      requestId: REQUEST_ID,
    });
    expect(reportExceptionSpy).not.toHaveBeenCalled();
  });
});
