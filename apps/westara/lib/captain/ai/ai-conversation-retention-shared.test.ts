import { describe, expect, it } from "vitest";

import {
  AI_CONVERSATION_PURGE_FORBIDDEN_LOG_KEYS,
  AI_CONVERSATION_RETENTION_DAYS,
  aiConversationPurgeLogPayload,
  aiConversationRetentionCutoff,
  decideAiConversationPurge,
  isAiConversationExpired,
  resolveAiConversationPurgeMode,
} from "@/lib/captain/ai/ai-conversation-retention-shared";

const NOW = new Date("2026-08-21T12:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;

function daysAgo(days: number, extraMs = 0): Date {
  return new Date(NOW.getTime() - days * DAY_MS - extraMs);
}

describe("aiConversationRetentionCutoff", () => {
  it("is exactly 30 days before now", () => {
    expect(aiConversationRetentionCutoff(NOW).toISOString()).toBe(
      "2026-07-22T12:00:00.000Z",
    );
  });
});

describe("isAiConversationExpired", () => {
  it("keeps threads touched within 30 days", () => {
    expect(isAiConversationExpired(NOW, NOW)).toBe(false);
    expect(isAiConversationExpired(daysAgo(29), NOW)).toBe(false);
  });

  it("keeps threads touched exactly 30 days ago (not older than)", () => {
    expect(
      isAiConversationExpired(aiConversationRetentionCutoff(NOW), NOW),
    ).toBe(false);
  });

  it("flags threads last touched before the 30-day cutoff", () => {
    expect(isAiConversationExpired(daysAgo(30, 1), NOW)).toBe(true);
    expect(isAiConversationExpired(daysAgo(31), NOW)).toBe(true);
  });
});

describe("resolveAiConversationPurgeMode", () => {
  it("defaults to dry-run", () => {
    expect(resolveAiConversationPurgeMode([])).toBe("dry-run");
    expect(resolveAiConversationPurgeMode(["--sample=5"])).toBe("dry-run");
  });

  it("requires an explicit --execute switch", () => {
    expect(resolveAiConversationPurgeMode(["--execute"])).toBe("execute");
    expect(
      resolveAiConversationPurgeMode(["node", "script.mts", "--execute"]),
    ).toBe("execute");
  });
});

describe("decideAiConversationPurge", () => {
  const list = {
    count: 3,
    cutoffIso: aiConversationRetentionCutoff(NOW).toISOString(),
    sampleIds: ["conv-a", "conv-b", "conv-c"],
  };

  it("dry-run with matches does not delete", () => {
    const decision = decideAiConversationPurge({ mode: "dry-run", list });
    expect(decision.willDelete).toBe(false);
    expect(decision.action).toBe("dry-run");
    expect(decision.count).toBe(3);
    expect(decision.retentionDays).toBe(AI_CONVERSATION_RETENTION_DAYS);
  });

  it("execute stays off when there is nothing to delete", () => {
    const decision = decideAiConversationPurge({
      mode: "execute",
      list: { ...list, count: 0, sampleIds: [] },
    });
    expect(decision.willDelete).toBe(false);
    expect(decision.action).toBe("noop");
  });

  it("execute with matches is the only path that deletes", () => {
    const decision = decideAiConversationPurge({ mode: "execute", list });
    expect(decision.willDelete).toBe(true);
    expect(decision.action).toBe("delete");
  });
});

describe("aiConversationPurgeLogPayload", () => {
  it("logs count and sample ids without PII fields", () => {
    const payload = aiConversationPurgeLogPayload(
      decideAiConversationPurge({
        mode: "dry-run",
        list: {
          count: 2,
          cutoffIso: "2026-07-22T12:00:00.000Z",
          sampleIds: ["aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"],
        },
      }),
    );

    expect(payload).toEqual({
      count: 2,
      cutoffIso: "2026-07-22T12:00:00.000Z",
      sampleIds: ["aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"],
      mode: "dry-run",
      action: "dry-run",
      willDelete: false,
      retentionDays: 30,
    });

    for (const key of AI_CONVERSATION_PURGE_FORBIDDEN_LOG_KEYS) {
      expect(payload).not.toHaveProperty(key);
    }
    expect(JSON.stringify(payload)).not.toMatch(
      /title|messages|content|userId|email/i,
    );
  });
});
