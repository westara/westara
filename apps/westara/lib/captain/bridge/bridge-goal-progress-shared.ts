/**
 * Sparziele on the Haushalt dashboard (2026-12-21): the ring should
 * encourage as the goal comes closer. It stays gold for the first half,
 * then shifts step by step to green; from 90 % the row gets a faint green
 * wash; a reached goal is fully green. A missed date stays quiet.
 */
import type { SavingsGoalStatus } from "@/lib/captain/budget/savings-goals-shared";

/** Below this the ring stays plain gold. */
export const BRIDGE_GOAL_GREEN_FROM_PCT = 50;

/** From here the row is "nearly there" and gets the green wash. */
export const BRIDGE_GOAL_NEAR_PCT = 90;

/** Share of green in the ring colour, 0–100. */
export function bridgeGoalGreenShare(
  percent: number,
  status: SavingsGoalStatus,
): number {
  if (status === "reached") return 100;
  if (status === "date_passed") return 0;
  const p = Number.isFinite(percent) ? Math.min(Math.max(percent, 0), 100) : 0;
  if (p <= BRIDGE_GOAL_GREEN_FROM_PCT) return 0;
  return Math.round(
    ((p - BRIDGE_GOAL_GREEN_FROM_PCT) / (100 - BRIDGE_GOAL_GREEN_FROM_PCT)) *
      100,
  );
}

/** Nearly there: open, on track and at least `BRIDGE_GOAL_NEAR_PCT`. */
export function bridgeGoalIsNear(
  percent: number,
  status: SavingsGoalStatus,
): boolean {
  return (
    status === "on_track" &&
    Number.isFinite(percent) &&
    percent >= BRIDGE_GOAL_NEAR_PCT
  );
}

/** The ring colour as CSS: gold mixed with the dashboard's green. */
export function bridgeGoalRingColor(greenShare: number): string {
  if (greenShare <= 0) return "var(--captain-gold)";
  if (greenShare >= 100) return "var(--dash-room)";
  return `color-mix(in oklch, var(--dash-room) ${greenShare}%, var(--captain-gold))`;
}
