/**
 * Ops read model for captain AI thumbs (`audit_log`, action `ai_answer_feedback`).
 * Pure aggregation — no DB.
 */

import {
  AI_ANSWER_FEEDBACK_ACTION,
  AI_FEEDBACK_REASON_CATEGORIES,
  AI_FEEDBACK_TASKS,
  type AiFeedbackRating,
  type AiFeedbackReasonCategory,
  type AiFeedbackTask,
} from "@/lib/captain/ai/ai-answer-feedback-shared";

export const AI_FEEDBACK_OPS_WINDOWS = [7, 30] as const;
export type AiFeedbackOpsWindowDays = (typeof AI_FEEDBACK_OPS_WINDOWS)[number];

export const AI_FEEDBACK_OPS_RECENT_LIMIT = 50;
export const AI_FEEDBACK_OPS_REASON_DISPLAY_MAX = 80;

export type AiFeedbackOpsAuditRow = {
  id: number;
  createdAt: Date;
  metadata: unknown;
};

export type AiFeedbackOpsParsedRow = {
  id: number;
  createdAt: Date;
  task: AiFeedbackTask;
  rating: AiFeedbackRating;
  fingerprintHash: string;
  reasonCategory: AiFeedbackReasonCategory | null;
  reasonNoteTruncated: string | null;
};

export type AiFeedbackOpsTaskCounts = {
  task: AiFeedbackTask;
  up: number;
  down: number;
  total: number;
  /** 0–1; null when total is 0 */
  downShare: number | null;
};

export type AiFeedbackOpsWindowSummary = {
  windowDays: AiFeedbackOpsWindowDays;
  totals: { up: number; down: number; total: number; downShare: number | null };
  byTask: AiFeedbackOpsTaskCounts[];
};

export type AiFeedbackOpsRecentEntry = {
  id: number;
  createdAt: string;
  task: AiFeedbackTask;
  rating: AiFeedbackRating;
  fingerprintHash: string;
  reasonCategory: AiFeedbackReasonCategory | null;
  /** Legacy rows only; free-text is not stored for new feedback. */
  reasonNoteTruncated: string | null;
  reasonNoteMayContainPersonalData: boolean;
};

export type AiFeedbackOpsReport = {
  action: typeof AI_ANSWER_FEEDBACK_ACTION;
  generatedAt: string;
  windows: AiFeedbackOpsWindowSummary[];
  recent: AiFeedbackOpsRecentEntry[];
  skippedInvalidRows: number;
};

function isTask(value: unknown): value is AiFeedbackTask {
  return (
    typeof value === "string" &&
    (AI_FEEDBACK_TASKS as readonly string[]).includes(value)
  );
}

function isRating(value: unknown): value is AiFeedbackRating {
  return value === "up" || value === "down";
}

function isReasonCategory(value: unknown): value is AiFeedbackReasonCategory {
  return (
    typeof value === "string" &&
    (AI_FEEDBACK_REASON_CATEGORIES as readonly string[]).includes(value)
  );
}

function truncateReasonNote(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length <= AI_FEEDBACK_OPS_REASON_DISPLAY_MAX) return trimmed;
  return `${trimmed.slice(0, AI_FEEDBACK_OPS_REASON_DISPLAY_MAX)}…`;
}

export function parseAiFeedbackAuditRow(
  row: AiFeedbackOpsAuditRow,
): AiFeedbackOpsParsedRow | null {
  if (!row.metadata || typeof row.metadata !== "object") return null;
  const meta = row.metadata as Record<string, unknown>;
  if (!isTask(meta.task) || !isRating(meta.rating)) return null;
  if (typeof meta.fingerprintHash !== "string") return null;
  const fingerprintHash = meta.fingerprintHash.trim().toLowerCase();
  if (!/^[a-f0-9]{8,32}$/.test(fingerprintHash)) return null;

  let reasonCategory: AiFeedbackReasonCategory | null = null;
  if (meta.reasonCategory != null) {
    if (!isReasonCategory(meta.reasonCategory)) return null;
    reasonCategory = meta.reasonCategory;
  }

  const reasonNoteTruncated =
    truncateReasonNote(meta.reasonNote) ??
    truncateReasonNote(meta.reasonText) ??
    null;

  return {
    id: row.id,
    createdAt: row.createdAt,
    task: meta.task,
    rating: meta.rating,
    fingerprintHash,
    reasonCategory,
    reasonNoteTruncated,
  };
}

function downShare(down: number, total: number): number | null {
  if (total <= 0) return null;
  return down / total;
}

function buildTaskCounts(
  rows: AiFeedbackOpsParsedRow[],
): AiFeedbackOpsTaskCounts[] {
  const byTask = new Map<AiFeedbackTask, { up: number; down: number }>();
  for (const task of AI_FEEDBACK_TASKS) {
    byTask.set(task, { up: 0, down: 0 });
  }
  for (const row of rows) {
    const bucket = byTask.get(row.task);
    if (!bucket) continue;
    if (row.rating === "up") bucket.up += 1;
    else bucket.down += 1;
  }
  return AI_FEEDBACK_TASKS.map((task) => {
    const { up, down } = byTask.get(task) ?? { up: 0, down: 0 };
    const total = up + down;
    return {
      task,
      up,
      down,
      total,
      downShare: downShare(down, total),
    };
  });
}

function summarizeWindow(
  windowDays: AiFeedbackOpsWindowDays,
  rows: AiFeedbackOpsParsedRow[],
): AiFeedbackOpsWindowSummary {
  let up = 0;
  let down = 0;
  for (const row of rows) {
    if (row.rating === "up") up += 1;
    else down += 1;
  }
  const total = up + down;
  return {
    windowDays,
    totals: { up, down, total, downShare: downShare(down, total) },
    byTask: buildTaskCounts(rows),
  };
}

export function aggregateAiFeedbackOpsReport(input: {
  rows: AiFeedbackOpsAuditRow[];
  generatedAt: Date;
  now?: Date;
}): AiFeedbackOpsReport {
  const now = input.now ?? input.generatedAt;
  const parsed: AiFeedbackOpsParsedRow[] = [];
  let skippedInvalidRows = 0;

  for (const row of input.rows) {
    const item = parseAiFeedbackAuditRow(row);
    if (!item) {
      skippedInvalidRows += 1;
      continue;
    }
    parsed.push(item);
  }

  const windows = AI_FEEDBACK_OPS_WINDOWS.map((windowDays) => {
    const since = new Date(now);
    since.setUTCDate(since.getUTCDate() - windowDays);
    const inWindow = parsed.filter((row) => row.createdAt >= since);
    return summarizeWindow(windowDays, inWindow);
  });

  const maxWindowDays = AI_FEEDBACK_OPS_WINDOWS.at(-1) ?? 30;
  const recentSince = new Date(now);
  recentSince.setUTCDate(recentSince.getUTCDate() - maxWindowDays);

  const recentParsed = [...parsed]
    .filter((row) => row.createdAt >= recentSince)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, AI_FEEDBACK_OPS_RECENT_LIMIT);

  const recent: AiFeedbackOpsRecentEntry[] = recentParsed.map((row) => ({
    id: row.id,
    createdAt: row.createdAt.toISOString(),
    task: row.task,
    rating: row.rating,
    fingerprintHash: row.fingerprintHash,
    reasonCategory: row.reasonCategory,
    reasonNoteTruncated: row.reasonNoteTruncated,
    reasonNoteMayContainPersonalData: row.reasonNoteTruncated != null,
  }));

  return {
    action: AI_ANSWER_FEEDBACK_ACTION,
    generatedAt: input.generatedAt.toISOString(),
    windows,
    recent,
    skippedInvalidRows,
  };
}
