import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/observability/report-exception", () => ({
  reportException: vi.fn(),
}));

import { EntitlementError } from "@/lib/entitlements/access";
import { reportException } from "@/lib/observability/report-exception";

import { respondEtoroConnectFailure } from "./etoro-connect-route-error";

const ctx = {
  requestId: "req_etoro_1",
  userId: "user_1",
  route: "etoro_connect.sync",
};

describe("respondEtoroConnectFailure", () => {
  beforeEach(() => {
    vi.mocked(reportException).mockReset();
  });

  it("maps encryption 503 without Sentry", async () => {
    const res = respondEtoroConnectFailure(
      new Error("ENCRYPTION_REQUIRED"),
      ctx,
    );
    expect(res.status).toBe(503);
    await expect(res.json()).resolves.toMatchObject({
      code: "ENCRYPTION_REQUIRED",
      requestId: "req_etoro_1",
    });
    expect(reportException).not.toHaveBeenCalled();
  });

  it("reports unknown 500", async () => {
    const res = respondEtoroConnectFailure(new Error("db exploded"), ctx);
    expect(res.status).toBe(500);
    expect(reportException).toHaveBeenCalled();
  });

  it("returns the symbol quota payload without Sentry", async () => {
    const res = respondEtoroConnectFailure(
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
      requestId: "req_etoro_1",
    });
    expect(reportException).not.toHaveBeenCalled();
  });
});
