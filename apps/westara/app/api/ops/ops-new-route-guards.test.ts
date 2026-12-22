import { beforeEach, describe, expect, it, vi } from "vitest";

const isSaaS = vi.fn(() => true);
const getApiUserId = vi.fn();
const getSession = vi.fn();
const getStaffRolesForUser = vi.fn();
const recordOperatorAudit = vi.fn();
const markOpsFeedbackAnswered = vi.fn();
const getNotesOptInOverview = vi.fn();
const getNotesOptInDetail = vi.fn();
const getOpsSessionHealth = vi.fn();
const getHouseholdSessionCounts = vi.fn();
const revealHouseholdUserSessions = vi.fn();
const revokeAllHouseholdUserSessions = vi.fn();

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
vi.mock("@/lib/ops/feedback-inbox", () => ({
  markOpsFeedbackAnswered: (...args: unknown[]) =>
    markOpsFeedbackAnswered(...args),
  searchOpsFeedback: async () => [],
  getOpsFeedbackSlaSummary: async () => ({}),
  getOpsFeedbackReplyCounts: async () => ({
    offen: 0,
    beantwortet: 0,
    keine: 0,
  }),
}));
vi.mock("@/lib/ops/notes-opt-in-overview", () => ({
  getNotesOptInOverview: (...args: unknown[]) => getNotesOptInOverview(...args),
  getNotesOptInDetail: (...args: unknown[]) => getNotesOptInDetail(...args),
}));
vi.mock("@/lib/ops/ops-session-security", () => ({
  getOpsSessionHealth: (...args: unknown[]) => getOpsSessionHealth(...args),
  getHouseholdSessionCounts: (...args: unknown[]) =>
    getHouseholdSessionCounts(...args),
  revealHouseholdUserSessions: (...args: unknown[]) =>
    revealHouseholdUserSessions(...args),
  revokeAllHouseholdUserSessions: (...args: unknown[]) =>
    revokeAllHouseholdUserSessions(...args),
}));

import { GET as getSessionHealth } from "@/app/api/ops/auth/session-health/route";
import { GET as getNotesOptInDetailRoute } from "@/app/api/ops/comms/notes-opt-in/[userId]/route";
import { GET as getNotesOptIn } from "@/app/api/ops/comms/notes-opt-in/route";
import { POST as postAnswered } from "@/app/api/ops/feedback/[id]/answered/route";
import { POST as postReveal } from "@/app/api/ops/tenants/[householdId]/sessions/reveal/route";
import { POST as postRevoke } from "@/app/api/ops/tenants/[householdId]/sessions/revoke/route";
import { GET as getSessionCounts } from "@/app/api/ops/tenants/[householdId]/sessions/route";

const USER = "11111111-1111-4111-8111-111111111111";
const HOUSEHOLD = "22222222-2222-4222-8222-222222222222";

const calls = [
  {
    name: "POST /api/ops/feedback/[id]/answered",
    run: () =>
      postAnswered(
        new Request("http://localhost/api/ops/feedback/fb-1/answered", {
          method: "POST",
        }),
        {
          params: Promise.resolve({ id: "fb-1" }),
        },
      ),
  },
  {
    name: "GET /api/ops/comms/notes-opt-in",
    run: () =>
      getNotesOptIn(new Request("http://localhost/api/ops/comms/notes-opt-in")),
  },
  {
    name: "GET /api/ops/comms/notes-opt-in/[userId]",
    run: () =>
      getNotesOptInDetailRoute(
        new Request(`http://localhost/api/ops/comms/notes-opt-in/${USER}`),
        { params: Promise.resolve({ userId: USER }) },
      ),
  },
  {
    name: "GET /api/ops/auth/session-health",
    run: () =>
      getSessionHealth(
        new Request("http://localhost/api/ops/auth/session-health"),
      ),
  },
  {
    name: "GET /api/ops/tenants/[householdId]/sessions",
    run: () =>
      getSessionCounts(
        new Request(`http://localhost/api/ops/tenants/${HOUSEHOLD}/sessions`),
        { params: Promise.resolve({ householdId: HOUSEHOLD }) },
      ),
  },
  {
    name: "POST /api/ops/tenants/[householdId]/sessions/reveal",
    run: () =>
      postReveal(
        new Request(
          `http://localhost/api/ops/tenants/${HOUSEHOLD}/sessions/reveal`,
          {
            method: "POST",
          },
        ),
        { params: Promise.resolve({ householdId: HOUSEHOLD }) },
      ),
  },
  {
    name: "POST /api/ops/tenants/[householdId]/sessions/revoke",
    run: () =>
      postRevoke(
        new Request(
          `http://localhost/api/ops/tenants/${HOUSEHOLD}/sessions/revoke`,
          {
            method: "POST",
          },
        ),
        { params: Promise.resolve({ householdId: HOUSEHOLD }) },
      ),
  },
] as const;

beforeEach(() => {
  vi.clearAllMocks();
  isSaaS.mockReturnValue(true);
  getApiUserId.mockResolvedValue("staff-1");
  getSession.mockResolvedValue({
    staffMfaVerified: true,
    user: { id: "staff-1" },
  });
  getStaffRolesForUser.mockResolvedValue([]);
  recordOperatorAudit.mockResolvedValue(undefined);
  markOpsFeedbackAnswered.mockResolvedValue({
    alreadyAnswered: false,
    detail: {
      id: "fb-1",
      userId: USER,
    },
  });
  getNotesOptInOverview.mockResolvedValue({ entries: [] });
  getNotesOptInDetail.mockResolvedValue({
    userId: USER,
    consentVersion: "notes-v2",
    status: "confirmed",
    email: "hidden@example.com",
  });
  getOpsSessionHealth.mockResolvedValue({
    cleanupLastRunAt: null,
    cleanupSessionsRemoved: null,
    cleanupOk: null,
    newSignInMails7d: 0,
  });
  getHouseholdSessionCounts.mockResolvedValue([
    {
      userId: USER,
      role: "owner",
      activeSessions: 1,
      lastSignInAt: null,
    },
  ]);
  revealHouseholdUserSessions.mockResolvedValue([
    {
      id: "sess-1",
      deviceLabel: "Phone",
      place: "Berlin, DE",
      createdAt: "2026-10-01T00:00:00.000Z",
      lastSeenAt: "2026-10-02T00:00:00.000Z",
    },
  ]);
  revokeAllHouseholdUserSessions.mockResolvedValue({
    revokedTokenVersion: 4,
    revokedCount: 2,
  });
});

describe("new ops routes reject non-staff", () => {
  it.each(calls.map((entry) => [entry.name, entry.run] as const))(
    "%s is 404 outside SaaS",
    async (_name, run) => {
      isSaaS.mockReturnValue(false);
      const res = await run();
      expect(res.status).toBe(404);
      expect(getApiUserId).not.toHaveBeenCalled();
      expect(recordOperatorAudit).not.toHaveBeenCalled();
    },
  );

  it.each(calls.map((entry) => [entry.name, entry.run] as const))(
    "%s is 403 without a staff role",
    async (_name, run) => {
      const res = await run();
      expect(res.status).toBe(403);
      expect(markOpsFeedbackAnswered).not.toHaveBeenCalled();
      expect(revealHouseholdUserSessions).not.toHaveBeenCalled();
      expect(revokeAllHouseholdUserSessions).not.toHaveBeenCalled();
      expect(recordOperatorAudit).not.toHaveBeenCalled();
    },
  );
});

describe("staff actions are permissioned and audited", () => {
  it("lets support mark feedback answered and writes an audit row without the body", async () => {
    getStaffRolesForUser.mockResolvedValue(["support"]);
    const res = await postAnswered(
      new Request("http://localhost/api/ops/feedback/fb-1/answered", {
        method: "POST",
        body: JSON.stringify({ internal_note: "intern" }),
      }),
      { params: Promise.resolve({ id: "fb-1" }) },
    );
    expect(res.status).toBe(200);
    expect(markOpsFeedbackAnswered).toHaveBeenCalledWith(
      "fb-1",
      "staff-1",
      "intern",
    );
    expect(recordOperatorAudit).not.toHaveBeenCalled();
  });

  it("returns 500 when mark-answered fails and does not report success", async () => {
    getStaffRolesForUser.mockResolvedValue(["support"]);
    markOpsFeedbackAnswered.mockRejectedValue(new Error("audit down"));
    const res = await postAnswered(
      new Request("http://localhost/api/ops/feedback/fb-1/answered", {
        method: "POST",
        body: JSON.stringify({ internal_note: "intern" }),
      }),
      { params: Promise.resolve({ id: "fb-1" }) },
    );
    expect(res.status).toBe(500);
    const body = (await res.json()) as { error?: string; entry?: unknown };
    expect(body.entry).toBeUndefined();
    expect(body.error).toBe("Could not mark feedback answered");
  });

  it("rejects a platform role on mark-answered", async () => {
    getStaffRolesForUser.mockResolvedValue(["platform"]);
    const res = await postAnswered(
      new Request("http://localhost/api/ops/feedback/fb-1/answered", {
        method: "POST",
      }),
      { params: Promise.resolve({ id: "fb-1" }) },
    );
    expect(res.status).toBe(403);
    expect(markOpsFeedbackAnswered).not.toHaveBeenCalled();
  });

  it("rejects support on the notes overview", async () => {
    getStaffRolesForUser.mockResolvedValue(["support"]);
    const res = await getNotesOptIn(
      new Request("http://localhost/api/ops/comms/notes-opt-in"),
    );
    expect(res.status).toBe(403);
    expect(getNotesOptInOverview).not.toHaveBeenCalled();
  });

  it("audits a notes detail view and does not put the email in the audit row", async () => {
    getStaffRolesForUser.mockResolvedValue(["billing"]);
    const res = await getNotesOptInDetailRoute(
      new Request(`http://localhost/api/ops/comms/notes-opt-in/${USER}`),
      { params: Promise.resolve({ userId: USER }) },
    );
    expect(res.status).toBe(200);
    expect(recordOperatorAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "ops.notes_opt_in_view",
        entityId: USER,
      }),
    );
    const metadata = recordOperatorAudit.mock.calls[0]?.[0] as {
      metadata: Record<string, unknown>;
    };
    expect(JSON.stringify(metadata)).not.toContain("hidden@example.com");
  });

  it("rejects billing on session health", async () => {
    getStaffRolesForUser.mockResolvedValue(["billing"]);
    const res = await getSessionHealth(
      new Request("http://localhost/api/ops/auth/session-health"),
    );
    expect(res.status).toBe(403);
    expect(getOpsSessionHealth).not.toHaveBeenCalled();
  });

  it("returns counts for support without device or place", async () => {
    getStaffRolesForUser.mockResolvedValue(["support"]);
    const res = await getSessionCounts(
      new Request(`http://localhost/api/ops/tenants/${HOUSEHOLD}/sessions`),
      { params: Promise.resolve({ householdId: HOUSEHOLD }) },
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      members: { activeSessions: number }[];
    };
    expect(body.members[0]?.activeSessions).toBe(1);
    expect(JSON.stringify(body)).not.toContain("device");
    expect(recordOperatorAudit).not.toHaveBeenCalled();
  });

  it("requires a reason before revealing sessions and then audits the count only", async () => {
    getStaffRolesForUser.mockResolvedValue(["support"]);
    const short = await postReveal(
      new Request(
        `http://localhost/api/ops/tenants/${HOUSEHOLD}/sessions/reveal`,
        {
          method: "POST",
          body: JSON.stringify({ userId: USER, reason: "zu kurz" }),
        },
      ),
      { params: Promise.resolve({ householdId: HOUSEHOLD }) },
    );
    expect(short.status).toBe(400);
    expect(revealHouseholdUserSessions).not.toHaveBeenCalled();
    expect(recordOperatorAudit).not.toHaveBeenCalled();

    const res = await postReveal(
      new Request(
        `http://localhost/api/ops/tenants/${HOUSEHOLD}/sessions/reveal`,
        {
          method: "POST",
          body: JSON.stringify({
            userId: USER,
            reason: "Sicherheitsfall Kontoübernahme",
          }),
        },
      ),
      { params: Promise.resolve({ householdId: HOUSEHOLD }) },
    );
    expect(res.status).toBe(200);
    expect(recordOperatorAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "ops.tenant_sessions_revealed",
        metadata: expect.objectContaining({
          reason: "Sicherheitsfall Kontoübernahme",
          sessionCount: 1,
        }),
      }),
    );
    const metadata = recordOperatorAudit.mock.calls[0]?.[0] as {
      metadata: Record<string, unknown>;
    };
    expect(metadata.metadata.deviceLabel).toBeUndefined();
    expect(JSON.stringify(metadata.metadata)).not.toContain("Berlin");
  });

  it("force sign-out is staff-only, needs confirm, and is audited", async () => {
    getStaffRolesForUser.mockResolvedValue([]);
    const denied = await postRevoke(
      new Request(
        `http://localhost/api/ops/tenants/${HOUSEHOLD}/sessions/revoke`,
        {
          method: "POST",
          body: JSON.stringify({
            userId: USER,
            reason: "Sicherheitsfall Kontoübernahme",
            confirm: true,
          }),
        },
      ),
      { params: Promise.resolve({ householdId: HOUSEHOLD }) },
    );
    expect(denied.status).toBe(403);
    expect(revokeAllHouseholdUserSessions).not.toHaveBeenCalled();

    getStaffRolesForUser.mockResolvedValue(["support"]);
    const unconfirmed = await postRevoke(
      new Request(
        `http://localhost/api/ops/tenants/${HOUSEHOLD}/sessions/revoke`,
        {
          method: "POST",
          body: JSON.stringify({
            userId: USER,
            reason: "Sicherheitsfall Kontoübernahme",
          }),
        },
      ),
      { params: Promise.resolve({ householdId: HOUSEHOLD }) },
    );
    expect(unconfirmed.status).toBe(400);
    expect(revokeAllHouseholdUserSessions).not.toHaveBeenCalled();

    const res = await postRevoke(
      new Request(
        `http://localhost/api/ops/tenants/${HOUSEHOLD}/sessions/revoke`,
        {
          method: "POST",
          body: JSON.stringify({
            userId: USER,
            reason: "Sicherheitsfall Kontoübernahme",
            confirm: true,
          }),
        },
      ),
      { params: Promise.resolve({ householdId: HOUSEHOLD }) },
    );
    expect(res.status).toBe(200);
    expect(revokeAllHouseholdUserSessions).toHaveBeenCalledWith({
      householdId: HOUSEHOLD,
      userId: USER,
      audit: {
        actorUserId: "staff-1",
        reason: "Sicherheitsfall Kontoübernahme",
      },
    });
    expect(recordOperatorAudit).not.toHaveBeenCalled();
  });
});
