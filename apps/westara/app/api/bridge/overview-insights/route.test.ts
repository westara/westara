import { beforeEach, describe, expect, it, vi } from "vitest";

const MARA = "00000000-0000-4000-8000-00000000000a";
const TOM = "00000000-0000-4000-8000-00000000000b";

const session = vi.hoisted(() => ({ userId: null as string | null }));
const writes = vi.hoisted(
  () => [] as { userId: string; scopeKey: string; write: unknown }[],
);

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({
  getApiUserId: vi.fn(async () => session.userId),
}));
vi.mock("@/lib/captain/ai/overview-insight-states", () => ({
  writeOverviewFactStates: vi.fn(
    async (userId: string, scopeKey: string, write: unknown) => {
      writes.push({ userId, scopeKey, write });
      return [];
    },
  ),
}));

import { POST } from "./route";

function post(body: unknown) {
  return POST(
    new Request("http://localhost/api/bridge/overview-insights", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  session.userId = MARA;
  writes.length = 0;
});

describe("POST /api/bridge/overview-insights", () => {
  it("401 without a session", async () => {
    session.userId = null;
    const res = await post({
      action: "hide",
      scopeKey: "me",
      factIds: ["cat-0000abcd"],
    });
    expect(res.status).toBe(401);
    expect(writes).toEqual([]);
  });

  it("writes for the session user only (body cannot name a user)", async () => {
    const res = await post({
      action: "move",
      scopeKey: `person:${TOM}`,
      factIds: ["sub-0000abcd"],
    });
    expect(res.status).toBe(200);
    expect(writes).toEqual([
      {
        userId: MARA,
        scopeKey: `person:${TOM}`,
        write: { action: "move", factIds: ["sub-0000abcd"] },
      },
    ]);
    const forged = await post({
      action: "hide",
      scopeKey: "me",
      factIds: ["sub-0000abcd"],
      userId: TOM,
    });
    expect(forged.status).toBe(400);
  });

  it.each([
    [
      "4 ids",
      {
        action: "seen",
        scopeKey: "all",
        factIds: [
          "cat-00000001",
          "cat-00000002",
          "cat-00000003",
          "cat-00000004",
        ],
      },
    ],
    ["no ids", { action: "seen", scopeKey: "all", factIds: [] }],
    [
      "bad action",
      { action: "delete", scopeKey: "all", factIds: ["cat-00000001"] },
    ],
    [
      "bad scope",
      { action: "hide", scopeKey: "household", factIds: ["cat-00000001"] },
    ],
    [
      "bad id",
      { action: "hide", scopeKey: "all", factIds: ["Lebensmittel 120 €"] },
    ],
  ])("400 for %s", async (_label, body) => {
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(writes).toEqual([]);
  });
});
