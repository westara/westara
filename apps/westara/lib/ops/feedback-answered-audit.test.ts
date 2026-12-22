import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const withServiceDb = vi.fn();
const insertOperatorAudit = vi.fn();

vi.mock("@/lib/db", () => ({
  withServiceDb: (...args: unknown[]) => withServiceDb(...args),
}));

vi.mock("@/lib/ops/operator-audit", () => ({
  insertOperatorAudit: (...args: unknown[]) => insertOperatorAudit(...args),
}));

import { markOpsFeedbackAnswered } from "@/lib/ops/feedback-inbox";

const USER = "11111111-1111-4111-8111-111111111111";

function chain(result: unknown, onAwait?: () => void) {
  const self: unknown = new Proxy(function query() {}, {
    get(_target, prop) {
      if (prop === "then") {
        return (
          onFulfilled: (value: unknown) => unknown,
          onRejected?: (reason: unknown) => unknown,
        ) => {
          onAwait?.();
          return Promise.resolve(result).then(onFulfilled, onRejected);
        };
      }
      return () => self;
    },
    apply() {
      return self;
    },
  });
  return self;
}

const existing = {
  id: "fb-1",
  internalNote: null as string | null,
  userId: USER,
};

const detailRow = {
  id: "fb-1",
  createdAt: new Date("2026-10-01T00:00:00.000Z"),
  topic: "general",
  sentiment: "🙂",
  status: "new",
  body: "The chart is blank",
  pageUrl: "/bridge",
  internalNote: "prior",
  resolvedAt: null,
  resolvedBy: null,
  resolvedByEmail: null,
  userId: USER,
  userEmail: "erika@example.com",
  householdId: null,
  householdName: null,
  replyRequested: true,
  planId: null,
  answeredByEmail: null,
};

describe("markOpsFeedbackAnswered", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    insertOperatorAudit.mockResolvedValue(undefined);
  });

  function installDb(input: { failAudit?: boolean }) {
    const ops: string[] = [];
    let committed = false;
    const tx = {
      execute: async () => {
        ops.push("lock");
      },
      select: () => chain([existing]),
      update: () => chain(undefined, () => ops.push("update")),
    };
    withServiceDb.mockImplementation(async (fn: (db: unknown) => unknown) => {
      if (withServiceDb.mock.calls.length === 1) {
        return fn({
          transaction: async (callback: (db: unknown) => Promise<unknown>) => {
            try {
              const value = await callback(tx);
              committed = true;
              return value;
            } catch (error) {
              committed = false;
              throw error;
            }
          },
        });
      }
      return fn({ select: () => chain([detailRow]) });
    });
    if (input.failAudit) {
      insertOperatorAudit.mockRejectedValue(new Error("audit down"));
    }
    return { ops, tx, committed: () => committed };
  }

  it("writes the answered note and the audit in one transaction", async () => {
    const db = installDb({});
    const result = await markOpsFeedbackAnswered("fb-1", "staff-1", "intern");
    expect(result?.alreadyAnswered).toBe(false);
    expect(result?.detail.id).toBe("fb-1");
    expect(db.ops).toEqual(["lock", "update"]);
    expect(insertOperatorAudit).toHaveBeenCalledWith(
      db.tx,
      expect.objectContaining({
        actorUserId: "staff-1",
        action: "ops.feedback_marked_answered",
        entityType: "user",
        entityId: USER,
        metadata: {
          feedbackId: "fb-1",
          alreadyAnswered: false,
          noteUpdated: true,
        },
      }),
    );
    expect(
      JSON.stringify(insertOperatorAudit.mock.calls[0]?.[1]),
    ).not.toContain("intern");
    expect(db.committed()).toBe(true);
  });

  it("returns no success and keeps the note when the audit insert throws", async () => {
    const db = installDb({ failAudit: true });
    await expect(
      markOpsFeedbackAnswered("fb-1", "staff-1", "intern"),
    ).rejects.toThrow("audit down");
    expect(db.committed()).toBe(false);
    expect(db.ops).toEqual(["lock", "update"]);
    expect(withServiceDb).toHaveBeenCalledTimes(1);
  });
});
