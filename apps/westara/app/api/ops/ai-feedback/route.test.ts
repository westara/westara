import { beforeEach, describe, expect, it, vi } from "vitest";

const isSaaS = vi.fn(() => true);
const getApiUserId = vi.fn();
const getSession = vi.fn();
const getStaffRolesForUser = vi.fn();
const recordOperatorAudit = vi.fn();
const buildAiFeedbackOpsReport = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("notFound");
  },
  redirect: () => {
    throw new Error("redirect");
  },
}));
vi.mock("@/lib/deployment/mode", () => ({
  isSaaS: () => isSaaS(),
}));
vi.mock("@/lib/auth/session", () => ({
  getApiUserId: () => getApiUserId(),
  getSession: () => getSession(),
}));
vi.mock("@/lib/ops/staff-roles", () => ({
  getStaffRolesForUser: () => getStaffRolesForUser(),
}));
vi.mock("@/lib/ops/staff-mfa-gate", () => ({
  resolveStaffMfaGate: async () => "ok",
}));
vi.mock("@/lib/ops/operator-audit", () => ({
  recordOperatorAudit: (...args: unknown[]) => recordOperatorAudit(...args),
}));
vi.mock("@/lib/ops/ai-answer-feedback-ops", () => ({
  buildAiFeedbackOpsReport: () => buildAiFeedbackOpsReport(),
}));

import { GET } from "@/app/api/ops/ai-feedback/route";

const USER = "11111111-1111-4111-8111-111111111111";

function opsRequest(): Request {
  return new Request("https://westara.test/api/ops/ai-feedback");
}

describe("GET /api/ops/ai-feedback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getApiUserId.mockResolvedValue(USER);
    getSession.mockResolvedValue({ user: { id: USER } });
    buildAiFeedbackOpsReport.mockResolvedValue({
      action: "ai_answer_feedback",
      generatedAt: "2026-10-08T12:00:00.000Z",
      windows: [],
      recent: [],
      skippedInvalidRows: 0,
    });
  });

  it("returns 403 for signed-in users without ops permission", async () => {
    getStaffRolesForUser.mockResolvedValue([]);

    const res = await GET(opsRequest());
    expect(res.status).toBe(403);
    expect(buildAiFeedbackOpsReport).not.toHaveBeenCalled();
  });

  it("returns 403 for billing staff", async () => {
    getStaffRolesForUser.mockResolvedValue(["billing"]);

    const res = await GET(opsRequest());
    expect(res.status).toBe(403);
    expect(buildAiFeedbackOpsReport).not.toHaveBeenCalled();
  });

  it("returns report for support staff", async () => {
    getStaffRolesForUser.mockResolvedValue(["support"]);

    const res = await GET(opsRequest());
    expect(res.status).toBe(200);
    expect(buildAiFeedbackOpsReport).toHaveBeenCalled();
  });

  it("returns report for platform staff", async () => {
    getStaffRolesForUser.mockResolvedValue(["platform"]);

    const res = await GET(opsRequest());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.report.action).toBe("ai_answer_feedback");
    expect(recordOperatorAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "ops.ai_feedback_view" }),
    );
  });
});
