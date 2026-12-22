/** 30-day AI conversation retention — cutoff, dry-run gate, log-safe payload. */

export const AI_CONVERSATION_RETENTION_DAYS = 30;
export const AI_CONVERSATION_RETENTION_SAMPLE_LIMIT = 20;

const DAY_MS = 24 * 60 * 60 * 1000;

export type AiConversationPurgeMode = "dry-run" | "execute";

export type ExpiredAiConversationList = {
  count: number;
  cutoffIso: string;
  sampleIds: string[];
};

export type AiConversationPurgeDecision = {
  mode: AiConversationPurgeMode;
  action: "noop" | "dry-run" | "delete";
  willDelete: boolean;
  count: number;
  cutoffIso: string;
  sampleIds: string[];
  retentionDays: number;
};

/** Keys that must never appear on retention logs (titles are truncated user text). */
export const AI_CONVERSATION_PURGE_FORBIDDEN_LOG_KEYS = [
  "title",
  "messages",
  "content",
  "text",
  "prompt",
  "userId",
  "user_id",
  "email",
] as const;

/** Threads last touched before this instant are older than 30 days. */
export function aiConversationRetentionCutoff(now: Date = new Date()): Date {
  return new Date(now.getTime() - AI_CONVERSATION_RETENTION_DAYS * DAY_MS);
}

/** Age uses `updated_at` (last activity), not `created_at`. Strictly older than 30 days. */
export function isAiConversationExpired(
  updatedAt: Date,
  now: Date = new Date(),
): boolean {
  return updatedAt.getTime() < aiConversationRetentionCutoff(now).getTime();
}

/** Default is dry-run. Delete only when argv includes `--execute`. */
export function resolveAiConversationPurgeMode(
  argv: readonly string[],
): AiConversationPurgeMode {
  return argv.includes("--execute") ? "execute" : "dry-run";
}

export function decideAiConversationPurge(input: {
  mode: AiConversationPurgeMode;
  list: ExpiredAiConversationList;
}): AiConversationPurgeDecision {
  const { mode, list } = input;
  const base = {
    mode,
    count: list.count,
    cutoffIso: list.cutoffIso,
    sampleIds: list.sampleIds,
    retentionDays: AI_CONVERSATION_RETENTION_DAYS,
  };
  if (list.count === 0) {
    return { ...base, action: "noop", willDelete: false };
  }
  if (mode === "execute") {
    return { ...base, action: "delete", willDelete: true };
  }
  return { ...base, action: "dry-run", willDelete: false };
}

/** Count + sample conversation UUIDs only. No titles, bodies, or user ids. */
export function aiConversationPurgeLogPayload(
  decision: AiConversationPurgeDecision,
): Record<string, unknown> {
  return {
    count: decision.count,
    cutoffIso: decision.cutoffIso,
    sampleIds: decision.sampleIds,
    mode: decision.mode,
    action: decision.action,
    willDelete: decision.willDelete,
    retentionDays: decision.retentionDays,
  };
}
