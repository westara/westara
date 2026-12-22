import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const requireOpsApiAccess = vi.fn();
const previewOrSendNotesDraft = vi.fn();
const recordOperatorAudit = vi.fn();

vi.mock("@/lib/ops/saas-ops-guard", () => ({
  requireOpsApiAccess: (...args: unknown[]) => requireOpsApiAccess(...args),
}));
vi.mock("@/lib/captain/comms/email-notes-send", () => ({
  previewOrSendNotesDraft: (...args: unknown[]) =>
    previewOrSendNotesDraft(...args),
}));
vi.mock("@/lib/ops/operator-audit", () => ({
  recordOperatorAudit: (...args: unknown[]) => recordOperatorAudit(...args),
}));

import { POST } from "@/app/api/ops/comms/notes-send/route";

const COMPED = "11111111-1111-4111-8111-111111111111";
const PUBLISHER = "22222222-2222-4222-8222-222222222222";

const DRAFT = {
  subject: "A quieter Overview",
  body: "We shipped a quieter Overview this week for confirmed notes.",
};

function postNotes(body: unknown): Promise<Response> {
  return POST(
    new Request("http://localhost/api/ops/comms/notes-send", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

describe("ops notes send permission", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("lets billing:comped preview without publish_gtm", async () => {
    requireOpsApiAccess.mockResolvedValue(COMPED);
    previewOrSendNotesDraft.mockResolvedValue({
      ok: true,
      result: { dryRun: true, subject: DRAFT.subject, body: DRAFT.body },
    });

    const response = await postNotes({ ...DRAFT, dryRun: true });

    expect(response.status).toBe(200);
    expect(requireOpsApiAccess).toHaveBeenCalledTimes(1);
    expect(requireOpsApiAccess).toHaveBeenCalledWith(
      "billing:comped",
      expect.objectContaining({ requestId: expect.any(String) }),
    );
    expect(previewOrSendNotesDraft).toHaveBeenCalledWith(
      expect.objectContaining({ dryRun: true, actorUserId: COMPED }),
    );
  });

  it("requires billing:publish_gtm for a live send", async () => {
    requireOpsApiAccess.mockImplementation(async (permission: string) =>
      permission === "billing:publish_gtm" ? PUBLISHER : COMPED,
    );
    previewOrSendNotesDraft.mockResolvedValue({
      ok: true,
      result: {
        dryRun: false,
        subject: DRAFT.subject,
        audience: { eligible: 2 },
        sent: 2,
        skipped: 0,
        failed: 0,
      },
    });
    recordOperatorAudit.mockResolvedValue(undefined);

    const response = await postNotes({
      ...DRAFT,
      dryRun: false,
      confirmCount: 2,
    });

    expect(response.status).toBe(200);
    expect(requireOpsApiAccess.mock.calls.map((call) => call[0])).toEqual([
      "billing:comped",
      "billing:publish_gtm",
    ]);
    expect(previewOrSendNotesDraft).toHaveBeenCalledWith(
      expect.objectContaining({ dryRun: false, actorUserId: PUBLISHER }),
    );
    expect(recordOperatorAudit).toHaveBeenCalledWith(
      expect.objectContaining({ actorUserId: PUBLISHER }),
    );
  });

  it("returns 403 when a comped-only actor tries to send", async () => {
    requireOpsApiAccess.mockImplementation(async (permission: string) => {
      if (permission === "billing:publish_gtm") {
        return Response.json(
          { error: "Forbidden", code: "FORBIDDEN" },
          { status: 403 },
        );
      }
      return COMPED;
    });

    const response = await postNotes({
      ...DRAFT,
      dryRun: false,
      confirmCount: 1,
    });

    expect(response.status).toBe(403);
    expect(previewOrSendNotesDraft).not.toHaveBeenCalled();
    expect(recordOperatorAudit).not.toHaveBeenCalled();
  });
});
