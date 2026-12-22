import { beforeEach, describe, expect, it, vi } from "vitest";

const requireOpsApiAccess = vi.fn();
const loadCustomerTimeline = vi.fn();
const recordOperatorAudit = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("@/lib/ops/saas-ops-guard", () => ({
  requireOpsApiAccess: (...args: unknown[]) => requireOpsApiAccess(...args),
}));
vi.mock("@/lib/ops/customer-timeline", () => ({
  loadCustomerTimeline: (...args: unknown[]) => loadCustomerTimeline(...args),
}));
vi.mock("@/lib/ops/operator-audit", () => ({
  recordOperatorAudit: (...args: unknown[]) => recordOperatorAudit(...args),
}));

import { GET } from "@/app/api/ops/users/[userId]/timeline/route";

const USER_ID = "11111111-1111-4111-8111-111111111111";

function call() {
  return GET(new Request("http://x/api/ops/users/timeline"), {
    params: Promise.resolve({ userId: USER_ID }),
  });
}

describe("GET /api/ops/users/[userId]/timeline", () => {
  beforeEach(() => {
    requireOpsApiAccess.mockReset();
    loadCustomerTimeline.mockReset();
    recordOperatorAudit.mockReset();
    recordOperatorAudit.mockResolvedValue(undefined);
  });

  it("returns 403 for a non-staff account and does not load the timeline", async () => {
    requireOpsApiAccess.mockResolvedValue(
      Response.json({ error: "Forbidden" }, { status: 403 }),
    );
    const response = await call();
    expect(response.status).toBe(403);
    expect(loadCustomerTimeline).not.toHaveBeenCalled();
    expect(recordOperatorAudit).not.toHaveBeenCalled();
  });

  it("returns the timeline for staff and records the view", async () => {
    requireOpsApiAccess.mockResolvedValue("actor-1");
    loadCustomerTimeline.mockResolvedValue({
      userId: USER_ID,
      householdId: null,
      events: [],
    });
    const response = await call();
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ userId: USER_ID });
    expect(loadCustomerTimeline).toHaveBeenCalledWith(
      USER_ID,
      expect.any(Date),
      null,
    );
    expect(recordOperatorAudit).toHaveBeenCalledWith({
      actorUserId: "actor-1",
      action: "ops.tenant_timeline_view",
      entityType: "user",
      entityId: USER_ID,
    });
  });

  it("returns 400 for a bad user id and does not load", async () => {
    requireOpsApiAccess.mockResolvedValue("actor-1");
    const response = await GET(new Request("http://x"), {
      params: Promise.resolve({ userId: "not-a-uuid" }),
    });
    expect(response.status).toBe(400);
    expect(loadCustomerTimeline).not.toHaveBeenCalled();
    expect(recordOperatorAudit).not.toHaveBeenCalled();
  });

  it("returns 400 for a bad household id and does not load", async () => {
    requireOpsApiAccess.mockResolvedValue("actor-1");
    const response = await GET(new Request("http://x?householdId=nope"), {
      params: Promise.resolve({ userId: USER_ID }),
    });
    expect(response.status).toBe(400);
    expect(loadCustomerTimeline).not.toHaveBeenCalled();
  });

  it("returns 404 when the user does not exist", async () => {
    requireOpsApiAccess.mockResolvedValue("actor-1");
    loadCustomerTimeline.mockResolvedValue(null);
    const response = await call();
    expect(response.status).toBe(404);
    expect(recordOperatorAudit).not.toHaveBeenCalled();
  });
});
