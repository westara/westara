import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { DomainError } from "@/lib/api/domain-error-shared";
import { REQUEST_ID_HEADER } from "@/lib/api/request-id-shared";
import { EntitlementError } from "@/lib/entitlements/access";
import { HouseholdWriteAccessError } from "@/lib/household/write-access";

vi.mock("@/lib/observability/report-exception", () => ({
  reportException: vi.fn(),
}));

import { reportException } from "@/lib/observability/report-exception";

import { mapBankAisRouteError } from "./bank-ais-route-errors";

const ctx = {
  requestId: "req_ais_1",
  userId: "user_1",
  route: "bank_ais.sync",
};

describe("mapBankAisRouteError", () => {
  beforeEach(() => {
    vi.mocked(reportException).mockReset();
  });

  it("maps viewer forbid with requestId", async () => {
    const res = mapBankAisRouteError(new HouseholdWriteAccessError(), ctx);
    expect(res.status).toBe(403);
    expect(res.headers.get(REQUEST_ID_HEADER)).toBe("req_ais_1");
    await expect(res.json()).resolves.toMatchObject({
      code: "VIEWER_READ_ONLY",
      requestId: "req_ais_1",
    });
  });

  it("maps missing Captain account as 400 without Sentry", async () => {
    const res = mapBankAisRouteError(new DomainError("ACCOUNT_REQUIRED"), ctx);
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      code: "ACCOUNT_REQUIRED",
      requestId: "req_ais_1",
    });
    expect(reportException).not.toHaveBeenCalled();
  });

  it("maps known connection not found without Sentry", async () => {
    const res = mapBankAisRouteError(new Error("CONNECTION_NOT_FOUND"), ctx);
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.requestId).toBe("req_ais_1");
    expect(reportException).not.toHaveBeenCalled();
  });

  it("maps entitlement with feature payload", async () => {
    const res = mapBankAisRouteError(
      new EntitlementError("FEATURE_LOCKED", "Upgrade for bank import.", {
        feature: "bank_open_banking",
      }),
      ctx,
    );
    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toMatchObject({
      code: "FEATURE_LOCKED",
      feature: "bank_open_banking",
      requestId: "req_ais_1",
    });
  });

  it("reports unknown 500", async () => {
    const res = mapBankAisRouteError(new Error("db exploded"), ctx);
    expect(res.status).toBe(500);
    expect(reportException).toHaveBeenCalled();
  });

  it("maps paused Holen as 503 without Sentry", async () => {
    const res = mapBankAisRouteError(
      new Error("ACCOUNT_AGGREGATION_SYNC_PAUSED"),
      ctx,
    );
    expect(res.status).toBe(503);
    expect(res.headers.get(REQUEST_ID_HEADER)).toBe("req_ais_1");
    await expect(res.json()).resolves.toMatchObject({
      code: "SYNC_PAUSED",
      error: "Bank sync is paused right now. Existing bookings stay.",
      requestId: "req_ais_1",
    });
    expect(reportException).not.toHaveBeenCalled();
  });

  it("maps paused connects as 503 without Sentry", async () => {
    const res = mapBankAisRouteError(
      new Error("ACCOUNT_AGGREGATION_CONNECTS_PAUSED"),
      ctx,
    );
    expect(res.status).toBe(503);
    await expect(res.json()).resolves.toMatchObject({
      code: "CONNECTS_PAUSED",
      requestId: "req_ais_1",
    });
    expect(reportException).not.toHaveBeenCalled();
  });

  it("maps not configured as 503 without Sentry", async () => {
    const res = mapBankAisRouteError(
      new Error("ACCOUNT_AGGREGATION_NOT_CONFIGURED"),
      ctx,
    );
    expect(res.status).toBe(503);
    await expect(res.json()).resolves.toMatchObject({
      code: "NOT_CONFIGURED",
      requestId: "req_ais_1",
    });
    expect(reportException).not.toHaveBeenCalled();
  });

  it("maps vendor auth as 503 without Sentry", async () => {
    const res = mapBankAisRouteError(new Error("BANKSAPI_HTTP_401"), ctx);
    expect(res.status).toBe(503);
    await expect(res.json()).resolves.toMatchObject({
      code: "VENDOR_AUTH",
      requestId: "req_ais_1",
    });
    expect(reportException).not.toHaveBeenCalled();
  });

  it("maps BANKSapi HTTP 402 as 503 without Sentry", async () => {
    const res = mapBankAisRouteError(new Error("BANKSAPI_HTTP_402"), ctx);
    expect(res.status).toBe(503);
    await expect(res.json()).resolves.toMatchObject({
      code: "VENDOR_PAYMENT_REQUIRED",
      requestId: "req_ais_1",
    });
    expect(reportException).not.toHaveBeenCalled();
  });

  it("maps BANKSapi HTTP 402 on reauth without Sentry", async () => {
    const res = mapBankAisRouteError(new Error("BANKSAPI_HTTP_402"), {
      requestId: "req_reauth_402",
      userId: "user_1",
      route: "bank_ais.connections.reauth",
    });
    expect(res.status).toBe(503);
    await expect(res.json()).resolves.toMatchObject({
      code: "VENDOR_PAYMENT_REQUIRED",
      requestId: "req_reauth_402",
    });
    expect(reportException).not.toHaveBeenCalled();
  });

  it("maps ZodError as 400", async () => {
    const res = mapBankAisRouteError(
      new z.ZodError([
        {
          code: "custom",
          path: ["connectionId"],
          message: "Invalid uuid",
        },
      ]),
      ctx,
    );
    expect(res.status).toBe(400);
  });
});
