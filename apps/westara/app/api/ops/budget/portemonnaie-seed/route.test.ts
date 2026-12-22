import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const guard = vi.fn();
const seed = vi.fn();
const undo = vi.fn();
const audit = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("@/lib/ops/saas-ops-guard", () => ({
  requireSuperAdminApiAccess: () => guard(),
}));
vi.mock("@/lib/ops/portemonnaie-qa-seed", () => ({
  seedPortemonnaieQa: (...a: unknown[]) => seed(...a),
  undoPortemonnaieQaSeed: (...a: unknown[]) => undo(...a),
}));
vi.mock("@/lib/ops/operator-audit", () => ({
  recordOperatorAudit: (...a: unknown[]) => audit(...a),
}));

import { POST } from "@/app/api/ops/budget/portemonnaie-seed/route";
import { DomainError } from "@/lib/api/domain-error-shared";
import {
  OPS_QA_SEED_HOUSEHOLD_IDS,
  opsQaSeedHouseholdAllowlist,
} from "@/lib/captain/budget/portemonnaie-enabled-shared";

const H = "22222222-2222-4222-8222-222222222222";
const U = "11111111-1111-4111-8111-111111111111";
const req = (body: unknown) =>
  new Request("http://x/api/ops/budget/portemonnaie-seed", {
    method: "POST",
    body: JSON.stringify(body),
  });

describe("POST /api/ops/budget/portemonnaie-seed (S5)", () => {
  const prevQa = process.env.PORTEMONNAIE_QA_HOUSEHOLD_IDS;

  beforeEach(() => {
    guard.mockReset();
    seed.mockReset();
    undo.mockReset();
    audit.mockReset();
  });

  afterEach(() => {
    if (prevQa === undefined) delete process.env.PORTEMONNAIE_QA_HOUSEHOLD_IDS;
    else process.env.PORTEMONNAIE_QA_HOUSEHOLD_IDS = prevQa;
  });

  it("with PORTEMONNAIE_QA_HOUSEHOLD_IDS unset, the code allowlist passes and a non-listed household stays out", () => {
    delete process.env.PORTEMONNAIE_QA_HOUSEHOLD_IDS;
    const allow = opsQaSeedHouseholdAllowlist();
    for (const id of OPS_QA_SEED_HOUSEHOLD_IDS) {
      expect(allow.has(id)).toBe(true);
    }
    expect(allow.has(H)).toBe(false);
  });

  it("maps an allowlist refusal to 403", async () => {
    guard.mockResolvedValue("actor");
    seed.mockRejectedValueOnce(
      new DomainError("FORBIDDEN", { httpStatus: 403 }),
    );
    expect(
      (await POST(req({ action: "seed", householdId: H, userId: U }))).status,
    ).toBe(403);
    expect(audit).not.toHaveBeenCalled();
  });

  it("normal users and non-super-admin staff never reach the seed", async () => {
    guard.mockResolvedValue(new Response(null, { status: 403 }));
    const res = await POST(req({ action: "seed", householdId: H, userId: U }));
    expect(res.status).toBe(403);
    expect(seed).not.toHaveBeenCalled();
    expect(undo).not.toHaveBeenCalled();
  });

  it("rejects unknown fields and bad ids", async () => {
    guard.mockResolvedValue("actor");
    expect(
      (await POST(req({ action: "seed", householdId: "x", userId: U }))).status,
    ).toBe(400);
    expect(
      (
        await POST(
          req({ action: "seed", householdId: H, userId: U, amount: 9 }),
        )
      ).status,
    ).toBe(400);
    expect(seed).not.toHaveBeenCalled();
  });

  it("seed and undo are audited", async () => {
    guard.mockResolvedValue("actor");
    seed.mockResolvedValue({ created: true });
    undo.mockResolvedValue({ removedAccounts: 2, removedRows: 3 });
    expect(
      (await POST(req({ action: "seed", householdId: H, userId: U }))).status,
    ).toBe(200);
    expect(
      (await POST(req({ action: "undo", householdId: H, userId: U }))).status,
    ).toBe(200);
    expect(
      audit.mock.calls.map((c) => (c[0] as { action: string }).action),
    ).toEqual([
      "ops.portemonnaie_qa_seeded",
      "ops.portemonnaie_qa_seed_undone",
    ]);
  });
});
