import { beforeEach, describe, expect, it, vi } from "vitest";

type Insert = { table: unknown; values: Record<string, unknown> };
const inserts: Insert[] = [];
const deletes: unknown[] = [];
let storedOff = false;

function fakeDb() {
  return {
    insert: (table: unknown) => ({
      values: (values: Record<string, unknown>) => {
        inserts.push({ table, values });
        const done = Promise.resolve();
        return Object.assign(done, {
          onConflictDoUpdate: async (cfg: { set: Record<string, unknown> }) => {
            storedOff = cfg.set.aiAutoInsightsOff === true;
          },
        });
      },
    }),
    delete: (table: unknown) => ({
      where: async () => {
        deletes.push(table);
      },
    }),
    select: () => ({
      from: () => ({
        where: () => ({ limit: async () => [{ off: storedOff }] }),
      }),
    }),
  };
}

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({
  getApiUserId: vi.fn(async () => "user-viewer-tom"),
}));
vi.mock("@/lib/captain/profile/ensure-captain-profile", () => ({
  withEnsuredUserSettingsWrite: vi.fn(
    async (_userId: string, fn: (db: unknown) => unknown) => fn(fakeDb()),
  ),
}));
vi.mock("@/lib/db", () => ({
  withUserDb: vi.fn(async (_userId: string, fn: (db: unknown) => unknown) =>
    fn(fakeDb()),
  ),
}));
vi.mock("@/lib/captain/integrations/xai-integration", () => ({
  getXaiIntegrationStatus: vi.fn(async () => ({
    autoInsightsOff: storedOff,
  })),
}));

import { GET, PATCH } from "@/app/api/settings/ai-auto-insights/route";
import { getApiUserId } from "@/lib/auth/session";
import { aiInsightsCache, auditLog } from "@/lib/db/domain-schema";

function patch(body: unknown): Request {
  return new Request("http://localhost/api/settings/ai-auto-insights", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  inserts.length = 0;
  deletes.length = 0;
  storedOff = false;
  vi.mocked(getApiUserId).mockResolvedValue("user-viewer-tom");
});

describe("/api/settings/ai-auto-insights", () => {
  it("lets a viewer switch their own insights off and writes one audit row with { off } only", async () => {
    const res = await PATCH(patch({ autoInsightsOff: true }));
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      autoInsightsOff: boolean;
      status: { autoInsightsOff: boolean };
    };
    expect(json.ok).toBe(true);
    expect(json.autoInsightsOff).toBe(true);
    expect(json.status.autoInsightsOff).toBe(true);

    const audits = inserts.filter((row) => row.table === auditLog);
    expect(audits).toHaveLength(1);
    expect(audits[0]?.values).toEqual({
      userId: "user-viewer-tom",
      action: "ai_auto_insights_objection",
      metadata: { off: true },
    });

    const settings = inserts.find((row) => row.table !== auditLog);
    expect(settings?.values.aiAutoInsightsOff).toBe(true);
    expect(settings?.values.aiAutoInsightsOffAt).toBeInstanceOf(Date);
    // Phrased Übersicht text is dropped in the same transaction.
    expect(deletes).toEqual([aiInsightsCache]);
  });

  it("clears the timestamp when switched back on", async () => {
    await PATCH(patch({ autoInsightsOff: false }));
    const settings = inserts.find((row) => row.table !== auditLog);
    expect(settings?.values.aiAutoInsightsOffAt).toBeNull();
    const audits = inserts.filter((row) => row.table === auditLog);
    expect(audits[0]?.values.metadata).toEqual({ off: false });
    expect(deletes).toHaveLength(0);
  });

  it("rejects unknown fields", async () => {
    const res = await PATCH(patch({ autoInsightsOff: true, apiKey: "x" }));
    expect(res.status).toBe(400);
    expect(inserts).toHaveLength(0);
  });

  it("requires a session", async () => {
    vi.mocked(getApiUserId).mockResolvedValue(null);
    const res = await PATCH(patch({ autoInsightsOff: true }));
    expect(res.status).toBe(401);
    expect(inserts).toHaveLength(0);
  });

  it("GET returns the stored flag", async () => {
    storedOff = true;
    const res = await GET(
      new Request("http://localhost/api/settings/ai-auto-insights"),
    );
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      ok: true,
      autoInsightsOff: true,
    });
  });
});
