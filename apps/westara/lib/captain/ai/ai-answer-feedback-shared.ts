/** Client-safe Ask / Explain answer feedback — no PII in the stored payload. */

import { redactIbanLikeTokens } from "@/lib/captain/ai/ai-tools-redact-shared";

export const AI_ANSWER_FEEDBACK_ACTION = "ai_answer_feedback";

export const AI_FEEDBACK_TASKS = [
  "chat",
  "explain_kpi",
  /** Monthly / scope insight cards (Dein Monat, insights sheet). */
  "insights",
  /** Übersicht "Neu für dich" card thumbs (fingerprint only). */
  "overview_insights",
] as const;
export type AiFeedbackTask = (typeof AI_FEEDBACK_TASKS)[number];

/** Explain replies are their own Ops bucket. Other Ask replies stay chat. */
export function askReplyFeedbackTask(
  messageId: string,
  explainReplyIds: ReadonlySet<string>,
): AiFeedbackTask {
  return explainReplyIds.has(messageId) ? "explain_kpi" : "chat";
}

export const AI_FEEDBACK_RATINGS = ["up", "down"] as const;
export type AiFeedbackRating = (typeof AI_FEEDBACK_RATINGS)[number];

export const AI_FEEDBACK_REASON_CATEGORIES = [
  "wrong_number",
  "wrong_scope",
  "not_helpful",
  "other",
] as const;
export type AiFeedbackReasonCategory =
  (typeof AI_FEEDBACK_REASON_CATEGORIES)[number];

export const AI_FEEDBACK_REASON_NOTE_MAX = 80;
export const AI_FEEDBACK_TOOL_NAMES_MAX = 8;

export type AiFeedbackRecord = {
  task: AiFeedbackTask;
  rating: AiFeedbackRating;
  fingerprintHash: string;
  toolNames: string[];
  reasonCategory: AiFeedbackReasonCategory | null;
};

const FORBIDDEN_PAYLOAD_KEYS = [
  "prompt",
  "payee",
  "amount",
  "iban",
  "messages",
  "content",
  "text",
] as const;

function isFeedbackTask(value: unknown): value is AiFeedbackTask {
  return (
    typeof value === "string" &&
    (AI_FEEDBACK_TASKS as readonly string[]).includes(value)
  );
}

function isFeedbackRating(value: unknown): value is AiFeedbackRating {
  return (
    typeof value === "string" &&
    (AI_FEEDBACK_RATINGS as readonly string[]).includes(value)
  );
}

function isReasonCategory(value: unknown): value is AiFeedbackReasonCategory {
  return (
    typeof value === "string" &&
    (AI_FEEDBACK_REASON_CATEGORIES as readonly string[]).includes(value)
  );
}

/** Identity hash of a fingerprint — not a secret, not reversible to PII. */
export function hashAiFeedbackFingerprint(raw: string): string {
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function sanitizeAiFeedbackToolNames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const names: string[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (typeof entry !== "string") continue;
    const name = entry.trim().slice(0, 48);
    if (!/^[a-z][a-z0-9_]{0,47}$/.test(name)) continue;
    if (seen.has(name)) continue;
    seen.add(name);
    names.push(name);
    if (names.length >= AI_FEEDBACK_TOOL_NAMES_MAX) break;
  }
  return names;
}

/**
 * Drop prompt/payee/amount/IBAN. Optional free-text is reduced to a reason
 * category only — never stored as a note.
 */
export function sanitizeAiFeedbackPayload(
  input: unknown,
): AiFeedbackRecord | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  for (const key of FORBIDDEN_PAYLOAD_KEYS) {
    if (key in raw) return null;
  }
  if (!isFeedbackTask(raw.task) || !isFeedbackRating(raw.rating)) return null;
  if (typeof raw.fingerprintHash !== "string") return null;
  const fingerprintHash = raw.fingerprintHash.trim().slice(0, 32);
  if (!/^[a-f0-9]{8,32}$/i.test(fingerprintHash)) return null;

  let reasonCategory: AiFeedbackReasonCategory | null = null;
  if (raw.reasonCategory != null) {
    if (!isReasonCategory(raw.reasonCategory)) return null;
    reasonCategory = raw.reasonCategory;
  } else if (typeof raw.reasonNote === "string") {
    const redacted = redactIbanLikeTokens(raw.reasonNote).trim();
    if (/\[account\]/i.test(redacted)) return null;
    if (redacted) reasonCategory = "other";
  }

  return {
    task: raw.task,
    rating: raw.rating,
    fingerprintHash: fingerprintHash.toLowerCase(),
    toolNames: sanitizeAiFeedbackToolNames(raw.toolNames),
    reasonCategory,
  };
}

/**
 * POST body. Drops a null reason and an empty tool list so the wire JSON
 * matches the schema even on a client that still builds the full record.
 */
export function aiFeedbackRequestBody(record: AiFeedbackRecord): {
  task: AiFeedbackTask;
  rating: AiFeedbackRating;
  fingerprintHash: string;
  toolNames?: string[];
  reasonCategory?: AiFeedbackReasonCategory;
} {
  return {
    task: record.task,
    rating: record.rating,
    fingerprintHash: record.fingerprintHash,
    ...(record.toolNames.length > 0 ? { toolNames: record.toolNames } : {}),
    ...(record.reasonCategory ? { reasonCategory: record.reasonCategory } : {}),
  };
}
