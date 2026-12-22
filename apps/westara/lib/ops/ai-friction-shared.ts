/**
 * Highlight AI failure kinds that look like plan/quota friction (ops monitoring).
 * Pure helpers — no secrets, no tenant PII.
 */

/** Error kinds that usually mean product/plan friction, not infra outages. */
export const AI_FRICTION_ERROR_KINDS = [
  "daily_cap",
  "monthly_cap",
  "monthly_limit",
  "monthly_limit_household",
  "plan_locked",
  "rate_limit",
  "no_credits",
  "household_required",
] as const;

export type AiFrictionErrorKind = (typeof AI_FRICTION_ERROR_KINDS)[number];

export type AiFrictionSummary = {
  /** Failures in friction kinds. */
  frictionFailures: number;
  /** All failures. */
  totalFailures: number;
  /** Friction share of failures (null if no failures). */
  frictionShare: number | null;
  byKind: { kind: string; count: number }[];
  detail: string;
};

export function isAiFrictionErrorKind(kind: string): boolean {
  return (AI_FRICTION_ERROR_KINDS as readonly string[]).includes(kind);
}

export function buildAiFrictionSummary(
  byErrorKind:
    | Record<string, number>
    | readonly { kind: string; count: number }[],
  totalFailures?: number,
): AiFrictionSummary {
  const pairs: { kind: string; count: number }[] = Array.isArray(byErrorKind)
    ? [...byErrorKind]
    : Object.entries(byErrorKind).map(([kind, count]) => ({ kind, count }));

  const friction = pairs
    .filter((row) => isAiFrictionErrorKind(row.kind) && row.count > 0)
    .sort((a, b) => b.count - a.count);

  const frictionFailures = friction.reduce((sum, row) => sum + row.count, 0);
  const total =
    totalFailures ??
    pairs.reduce((sum, row) => sum + (row.count > 0 ? row.count : 0), 0);

  const frictionShare =
    total > 0 ? Math.min(1, frictionFailures / total) : null;

  let detail: string;
  if (total === 0) {
    detail = "No AI failures in window";
  } else if (frictionFailures === 0) {
    detail = `${total} failure${total === 1 ? "" : "s"} · none look like quota/plan friction`;
  } else {
    const top = friction
      .slice(0, 3)
      .map((row) => `${row.kind}:${row.count}`)
      .join(" · ");
    detail = `${frictionFailures}/${total} friction · ${top}`;
  }

  return {
    frictionFailures,
    totalFailures: total,
    frictionShare,
    byKind: friction,
    detail,
  };
}
