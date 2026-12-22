import { beforeEach, describe, expect, it, vi } from "vitest";

import { REQUEST_ID_HEADER } from "@/lib/api/request-id-shared";
import { DonationError } from "@/lib/billing/donations";
import { BillingModeError } from "@/lib/billing/mode";
import { PortalSessionError } from "@/lib/billing/portal-session";
import { StripeModeNotLoadedError } from "@/lib/billing/stripe-mode";
import {
  StripeModeConfigError,
  StripeModeNotConfiguredError,
} from "@/lib/billing/stripe-mode-shared";
import { SubscriptionError } from "@/lib/billing/subscription-errors";

vi.mock("@/lib/observability/report-exception", () => ({
  reportException: vi.fn(),
}));

import { reportException } from "@/lib/observability/report-exception";

import {
  mapBillingDonationRouteError,
  mapBillingSubscriptionRouteError,
} from "./billing-route-errors";

const ctx = {
  requestId: "req_billing_1",
  userId: "user_1",
  route: "billing.subscriptions.checkout",
  fallbackMessage: "Checkout failed.",
};

describe("mapBillingSubscriptionRouteError", () => {
  beforeEach(() => {
    vi.mocked(reportException).mockReset();
  });

  it("maps known SubscriptionError with requestId and no Sentry", async () => {
    const res = mapBillingSubscriptionRouteError(
      new SubscriptionError("OWNER_REQUIRED"),
      ctx,
    );
    expect(res.status).toBe(403);
    expect(res.headers.get(REQUEST_ID_HEADER)).toBe("req_billing_1");
    const body = await res.json();
    expect(body).toMatchObject({
      error: "OWNER_REQUIRED",
      code: "OWNER_REQUIRED",
      requestId: "req_billing_1",
    });
    expect(reportException).not.toHaveBeenCalled();
  });

  it("maps demo billing block as 403", async () => {
    const res = mapBillingSubscriptionRouteError(
      new SubscriptionError("DEMO_BILLING_BLOCKED"),
      ctx,
    );
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.code).toBe("DEMO_BILLING_BLOCKED");
  });

  it("maps price not configured as 503 with requestId", async () => {
    const res = mapBillingSubscriptionRouteError(
      new SubscriptionError("SUBSCRIPTION_PRICE_NOT_CONFIGURED"),
      ctx,
    );
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.requestId).toBe("req_billing_1");
    expect(reportException).not.toHaveBeenCalled();
  });

  it("maps a missing stripe mode as 503 without Sentry", async () => {
    const res = mapBillingSubscriptionRouteError(
      new StripeModeNotConfiguredError(),
      ctx,
    );
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body).toMatchObject({
      error: "STRIPE_MODE_NOT_CONFIGURED",
      code: "STRIPE_MODE_NOT_CONFIGURED",
      requestId: "req_billing_1",
    });
    expect(reportException).not.toHaveBeenCalled();
  });

  it("maps BillingModeError STRIPE_NOT_CONFIGURED as 503", async () => {
    const res = mapBillingSubscriptionRouteError(
      new BillingModeError("STRIPE_NOT_CONFIGURED"),
      ctx,
    );
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error).toBe("STRIPE_NOT_CONFIGURED");
  });

  it("maps a missing portal customer without Sentry", async () => {
    const res = mapBillingSubscriptionRouteError(
      new PortalSessionError("PORTAL_CUSTOMER_MISSING"),
      { ...ctx, route: "billing.subscriptions.portal" },
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body).toMatchObject({
      error: "PORTAL_CUSTOMER_MISSING",
      code: "PORTAL_CUSTOMER_MISSING",
      requestId: "req_billing_1",
    });
    expect(reportException).not.toHaveBeenCalled();
  });

  it("maps an unconfigured portal as 503 without Sentry", async () => {
    const res = mapBillingSubscriptionRouteError(
      new PortalSessionError("PORTAL_NOT_CONFIGURED"),
      { ...ctx, route: "billing.subscriptions.portal" },
    );
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.code).toBe("PORTAL_NOT_CONFIGURED");
    expect(reportException).not.toHaveBeenCalled();
  });

  it("reports an unexpected portal failure and keeps the code", async () => {
    const cause = new Error("stripe network boom");
    const res = mapBillingSubscriptionRouteError(
      new PortalSessionError("PORTAL_UNAVAILABLE", cause),
      { ...ctx, route: "billing.subscriptions.portal" },
    );
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.code).toBe("PORTAL_UNAVAILABLE");
    expect(reportException).toHaveBeenCalledWith(
      cause,
      expect.objectContaining({
        requestId: "req_billing_1",
        route: "billing.subscriptions.portal",
      }),
    );
  });

  it("maps a stripe key mismatch as 503 without Sentry", async () => {
    const res = mapBillingSubscriptionRouteError(
      new StripeModeConfigError("live", ["secretKey"]),
      ctx,
    );
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.code).toBe("STRIPE_MODE_KEYS_MISSING");
    expect(reportException).not.toHaveBeenCalled();
  });

  it("maps an unloaded stripe mode as 503 without Sentry", async () => {
    const res = mapBillingSubscriptionRouteError(
      new StripeModeNotLoadedError(),
      ctx,
    );
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.code).toBe("STRIPE_MODE_NOT_LOADED");
    expect(reportException).not.toHaveBeenCalled();
  });

  it("reports unknown 500 via mapApiError", async () => {
    const res = mapBillingSubscriptionRouteError(
      new Error("stripe network boom"),
      ctx,
    );
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.requestId).toBe("req_billing_1");
    expect(body.error).toMatch(/wrong|failed|try again/i);
    expect(reportException).toHaveBeenCalled();
  });
});

describe("mapBillingDonationRouteError", () => {
  beforeEach(() => {
    vi.mocked(reportException).mockReset();
  });

  it("maps a missing stripe mode as 503 without Sentry", async () => {
    const res = mapBillingDonationRouteError(
      new StripeModeNotConfiguredError(),
      {
        ...ctx,
        route: "billing.donations.checkout",
      },
    );
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.code).toBe("STRIPE_MODE_NOT_CONFIGURED");
    expect(reportException).not.toHaveBeenCalled();
  });

  it("maps DonationError with requestId", async () => {
    const res = mapBillingDonationRouteError(
      new DonationError("OWNER_REQUIRED"),
      {
        ...ctx,
        route: "billing.donations.checkout",
      },
    );
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body).toMatchObject({
      error: "OWNER_REQUIRED",
      requestId: "req_billing_1",
    });
  });

  it("maps a demo donation block as 403", async () => {
    const res = mapBillingDonationRouteError(
      new DonationError("DEMO_BILLING_BLOCKED"),
      { ...ctx, route: "billing.donations.checkout" },
    );
    expect(res.status).toBe(403);
  });
});
