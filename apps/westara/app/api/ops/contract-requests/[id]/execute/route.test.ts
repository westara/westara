import { beforeEach, describe, expect, it, vi } from "vitest";

const getApiUserId = vi.fn();
const getStaffRolesForUser = vi.fn();
const executeContractRequest = vi.fn();
const recordOperatorAudit = vi.fn();

vi.mock("@/lib/auth/session", () => ({
  getApiUserId: () => getApiUserId(),
  getSession: async () => ({ staffMfaVerified: true }),
}));
vi.mock("@/lib/deployment/mode", async (orig) => ({
  ...(await orig<typeof import("@/lib/deployment/mode")>()),
  isSaaS: () => true,
}));
vi.mock("@/lib/ops/staff-roles", () => ({
  getStaffRolesForUser: (...a: unknown[]) => getStaffRolesForUser(...a),
}));
vi.mock("@/lib/ops/staff-mfa-gate", () => ({
  resolveStaffMfaGate: async () => "ok",
}));
vi.mock("@/lib/billing/contract-request-adapters", () => ({
  productionContractRequestDeps: () => ({}),
}));
vi.mock("@/lib/billing/contract-request-execution", () => ({
  executeContractRequest: (...a: unknown[]) => executeContractRequest(...a),
}));
vi.mock("@/lib/ops/contract-requests-ops", () => ({
  searchOpsContractRequests: async () => [{ id: ID, matchedHouseholdId: null }],
}));
vi.mock("@/lib/ops/operator-audit", () => ({
  recordOperatorAudit: (...a: unknown[]) => recordOperatorAudit(...a),
}));

const ID = "0f0f0f0f-1111-4222-8333-444444444444";
const USER = "11111111-1111-4111-8111-111111111111";

function call() {
  return import("./route").then(({ POST }) =>
    POST(
      new Request(`http://localhost/api/ops/contract-requests/${ID}/execute`, {
        method: "POST",
      }),
      { params: Promise.resolve({ id: ID }) },
    ),
  );
}

describe("POST /api/ops/contract-requests/[id]/execute", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getApiUserId.mockResolvedValue(USER);
    executeContractRequest.mockResolvedValue({
      ok: true,
      alreadyExecuted: false,
      status: "needs_review",
      stripeAction: "cancel_immediately",
    });
  });

  it.each([["support"], ["billing"], ["platform"]])(
    "%s staff cannot execute (super_admin only)",
    async (role) => {
      getStaffRolesForUser.mockResolvedValue([role]);
      const res = await call();
      expect(res.status).toBe(403);
      expect(executeContractRequest).not.toHaveBeenCalled();
    },
  );

  it("signed-out callers cannot execute", async () => {
    getApiUserId.mockResolvedValue(null);
    const res = await call();
    expect(res.status).toBe(401);
    expect(executeContractRequest).not.toHaveBeenCalled();
  });

  it("super_admin executes and is audited as the actor", async () => {
    getStaffRolesForUser.mockResolvedValue(["super_admin"]);
    const res = await call();
    expect(res.status).toBe(200);
    expect(executeContractRequest).toHaveBeenCalledWith(ID, USER, {});
    expect(recordOperatorAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: USER,
        action: "ops.contract_request_executed",
      }),
    );
  });

  it("objection → 409, not audited as executed", async () => {
    getStaffRolesForUser.mockResolvedValue(["super_admin"]);
    executeContractRequest.mockResolvedValueOnce({
      ok: false,
      code: "OBJECTED",
    });
    const res = await call();
    expect(res.status).toBe(409);
    expect(recordOperatorAudit).not.toHaveBeenCalled();
  });
});
