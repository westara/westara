/**
 * Family AI-pool attribution at charge time.
 * A stamped `metadata.householdId` is the household that was billed.
 * An unstamped legacy row counts only inside a membership window.
 */

import { sumAuditCredits } from "@/lib/captain/ai/ai-monthly-credits-shared";

export type AiPoolMembershipWindow = {
  userId: string;
  joinedAt: Date;
  /** null while the captain is still a member. */
  leftAt: Date | null;
};

export type AiPoolChargeRow = {
  userId: string;
  createdAt: Date;
  metadata: unknown;
};

/** Household stamped on an `ai_chat` row, when the charge named one. */
export function stampedAiPoolHouseholdId(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== "object") return null;
  const value = (metadata as { householdId?: unknown }).householdId;
  return typeof value === "string" && value.length > 0 ? value : null;
}

function timeMs(value: Date | null | undefined): number | null {
  if (!(value instanceof Date)) return null;
  const ms = value.getTime();
  return Number.isNaN(ms) ? null : ms;
}

function windowCoversCharge(
  window: AiPoolMembershipWindow,
  userId: string,
  atMs: number,
): boolean {
  if (window.userId !== userId) return false;
  const joined = timeMs(window.joinedAt);
  if (joined == null || joined > atMs) return false;
  if (window.leftAt == null) return true;
  const left = timeMs(window.leftAt);
  return left != null && left >= atMs;
}

/**
 * True when this `ai_chat` row draws from `householdId`.
 * The stamp wins. Otherwise the row must sit inside a join/leave window.
 */
export function aiChargeCountsForHouseholdPool(
  row: AiPoolChargeRow,
  householdId: string,
  windows: readonly AiPoolMembershipWindow[],
): boolean {
  const stamped = stampedAiPoolHouseholdId(row.metadata);
  if (stamped) return stamped === householdId;
  const at = timeMs(row.createdAt);
  if (at == null) return false;
  return windows.some((window) => windowCoversCharge(window, row.userId, at));
}

/** Billed credits of the rows that belong to this household pool. */
export function sumHouseholdPoolCredits(
  rows: readonly AiPoolChargeRow[],
  householdId: string,
  windows: readonly AiPoolMembershipWindow[],
): number {
  return sumAuditCredits(
    rows.filter((row) =>
      aiChargeCountsForHouseholdPool(row, householdId, windows),
    ),
  );
}
