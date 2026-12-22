import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/observability/report-exception", () => ({
  reportException: vi.fn(),
}));

import { EntitlementError } from "@/lib/entitlements/access";
import { reportException } from "@/lib/observability/report-exception";

import { respondWealthapiConnectFailure } from "./wealthapi-connect-route-error";

const ctx = {
  requestId: "req_wa_1",
  userId: "user_1",
  route: "wealthapi_connect.sync",
};

describe("respondWealthapiConnectFailure", () => {
  beforeEach(() => {
    vi.mocked(reportException).mockReset();
  });

  it("maps not-configured 503 without Sentry", async () => {
    const res = respondWealthapiConnectFailure(
      new Error("WEALTHAPI_NOT_CONFIGURED"),
      ctx,
    );
    expect(res.status).toBe(503);
    await expect(res.json()).resolves.toMatchObject({
      code: "WEALTHAPI_NOT_CONFIGURED",
      requestId: "req_wa_1",
    });
    expect(reportException).not.toHaveBeenCalled();
  });

  it("reports unknown 500", async () => {
    const res = respondWealthapiConnectFailure(new Error("db exploded"), ctx);
    expect(res.status).toBe(500);
    expect(reportException).toHaveBeenCalled();
  });

  it("returns the symbol quota payload without Sentry", async () => {
    const res = respondWealthapiConnectFailure(
      new EntitlementError(
        "QUOTA_EXCEEDED",
        "Plan limit reached for max_symbols (25/25)",
        {
          quota: "max_symbols",
        },
      ),
      ctx,
    );
    expect(res.status).toBe(429);
    await expect(res.json()).resolves.toMatchObject({
      code: "QUOTA_EXCEEDED",
      quota: "max_symbols",
      requestId: "req_wa_1",
    });
    expect(reportException).not.toHaveBeenCalled();
  });
});
