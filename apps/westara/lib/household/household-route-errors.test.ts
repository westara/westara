import { beforeEach, describe, expect, it, vi } from "vitest";

import { REQUEST_ID_HEADER } from "@/lib/api/request-id-shared";
import { EntitlementError } from "@/lib/entitlements/access";
import { reportException } from "@/lib/observability/report-exception";

vi.mock("@/lib/observability/report-exception", () => ({
  reportException: vi.fn(),
}));

import {
  mapHouseholdInviteRouteError,
  mapHouseholdMemberRouteError,
} from "./household-route-errors";
import { HouseholdInviteError } from "./invites";

const ctx = {
  requestId: "req_hh_1",
  userId: "user_1",
  route: "settings.household.invites.create",
};

describe("mapHouseholdInviteRouteError", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("preserves entitlement feature/quota payload with requestId", async () => {
    const err = new EntitlementError(
      "FEATURE_LOCKED",
      "Upgrade to invite partners.",
      { feature: "household_invites" },
    );
    const res = mapHouseholdInviteRouteError(err, ctx);
    expect(res.status).toBe(403);
    expect(res.headers.get(REQUEST_ID_HEADER)).toBe("req_hh_1");
    const body = await res.json();
    expect(body).toMatchObject({
      error: "Upgrade to invite partners.",
      code: "FEATURE_LOCKED",
      feature: "household_invites",
      requestId: "req_hh_1",
    });
  });
});

describe("mapHouseholdInviteRouteError email failures", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("answers a missing email provider with 503, its code and the message", async () => {
    const res = mapHouseholdInviteRouteError(
      new HouseholdInviteError(
        "EMAIL_NOT_CONFIGURED",
        "Invites need email, and email isn't set up on this server yet.",
      ),
      ctx,
    );
    expect(res.status).toBe(503);
    expect(reportException).not.toHaveBeenCalled();
    expect(res.headers.get(REQUEST_ID_HEADER)).toBe("req_hh_1");
    expect(await res.json()).toEqual({
      error: "Invites need email, and email isn't set up on this server yet.",
      code: "INVITE_EMAIL_NOT_CONFIGURED",
      requestId: "req_hh_1",
    });
  });

  it("answers a failed send with 502 and its code, not a bare 500", async () => {
    const res = mapHouseholdInviteRouteError(
      new HouseholdInviteError(
        "EMAIL_SEND_FAILED",
        "The invite email could not be sent, so no invite was saved. Try again in a moment.",
      ),
      ctx,
    );
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({
      code: "INVITE_EMAIL_FAILED",
      requestId: "req_hh_1",
    });
    expect(reportException).toHaveBeenCalledWith(
      expect.any(HouseholdInviteError),
      expect.objectContaining({
        requestId: "req_hh_1",
        route: "settings.household.invites.create",
        tags: expect.objectContaining({ code: "INVITE_EMAIL_FAILED" }),
      }),
    );
  });

  it("keeps unknown errors as the generic 500", async () => {
    const res = mapHouseholdInviteRouteError(new Error("boom"), ctx);
    expect(res.status).toBe(500);
  });
});

describe("mapHouseholdMemberRouteError", () => {
  it("preserves quota entitlement payload", async () => {
    const err = new EntitlementError(
      "QUOTA_EXCEEDED",
      "Member limit reached.",
      {
        quota: "max_household_members",
      },
    );
    const res = mapHouseholdMemberRouteError(err, {
      ...ctx,
      route: "settings.household.members.update",
    });
    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body).toMatchObject({
      code: "QUOTA_EXCEEDED",
      quota: "max_household_members",
      requestId: "req_hh_1",
    });
  });
});
