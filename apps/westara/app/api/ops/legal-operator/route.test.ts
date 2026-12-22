import { DEFAULT_MARKETING_LEGAL_OPERATOR } from "@captain/marketing-shared";
import { beforeEach, describe, expect, it, vi } from "vitest";

const purge = vi.hoisted(() => vi.fn());
const setOperator = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/ops/saas-ops-guard", () => ({
  requireOpsApiAccess: async () => "user-1",
  requireSuperAdminApiAccess: async () => "user-1",
}));
vi.mock("@/lib/ops/staff-roles", () => ({
  getStaffRolesForUser: async () => [],
}));
vi.mock("@/lib/ops/operator-audit", () => ({
  recordOperatorAudit: async () => undefined,
}));
vi.mock("@/lib/ops/legal-posture", () => ({
  resolveLegalMarketingOrigin: () => "https://www.example.test",
}));
vi.mock("@/lib/ops/legal-operator-store", () => ({
  getResolvedLegalOperator: async () => ({}),
  setLegalOperator: (...args: unknown[]) => setOperator(...args),
}));
vi.mock("@/lib/ops/legal-operator-purge", () => ({
  purgeLegalOperatorCaches: () => purge(),
}));

import { PATCH } from "@/app/api/ops/legal-operator/route";

const body = {
  serviceName: "Westara",
  operatorName: "Westara Neu GbR",
  legalForm: "GbR",
  partners: "A, B",
  address: "Musterstr. 1, 10115 Berlin",
  email: "legal@example.test",
  phone: "",
  vatId: "",
  jurisdiction: "Berlin",
  policyVersion: "2026-12-18",
};

const patch = () =>
  PATCH(
    new Request("http://x/api/ops/legal-operator", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );

describe("PATCH /api/ops/legal-operator purge", () => {
  beforeEach(() => {
    purge.mockReset();
    setOperator.mockReset();
    setOperator.mockImplementation(async (operator: unknown) => ({
      operator: operator ?? DEFAULT_MARKETING_LEGAL_OPERATOR,
      source: "ops",
      updatedAt: "2026-12-18T10:00:00.000Z",
      updatedBy: "user-1",
    }));
  });

  it("purges the legal-identity caches after a successful save", async () => {
    purge.mockResolvedValue({ cdn: "ok", marketing: "ok" });
    const res = await patch();
    expect(res.status).toBe(200);
    expect(purge).toHaveBeenCalledTimes(1);
  });

  it("still returns success when the purge reports failures", async () => {
    purge.mockResolvedValue({ cdn: "failed", marketing: "failed" });
    const res = await patch();
    expect(res.status).toBe(200);
    expect(((await res.json()) as { ok: boolean }).ok).toBe(true);
  });

  it("does not purge when the save fails", async () => {
    setOperator.mockRejectedValue(new Error("db down"));
    const res = await patch();
    expect(res.status).toBeGreaterThanOrEqual(500);
    expect(purge).not.toHaveBeenCalled();
  });
});
