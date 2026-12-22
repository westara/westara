/**
 * Ops aggregates for Help & Learn guide thumbs.
 * Pure helpers — no DB, no PII (item ids only).
 */

export type HelpUsefulItemStat = {
  itemId: string;
  yesCount: number;
  noCount: number;
  total: number;
  /** noCount / total when total > 0; otherwise null. */
  noRate: number | null;
};

export type HelpUsefulStatsSnapshot = {
  asOf: string;
  /** Distinct guides with ≥1 vote. */
  guideCount: number;
  totalVotes: number;
  yesVotes: number;
  noVotes: number;
  /** Top guides by not-helpful count (then no-rate, then total). */
  leastHelpful: HelpUsefulItemStat[];
  /** Top guides by helpful count (then total). */
  mostHelpful: HelpUsefulItemStat[];
};

export const DEFAULT_HELP_USEFUL_TOP_LIMIT = 15;
export const MAX_HELP_USEFUL_TOP_LIMIT = 50;

export function clampHelpUsefulTopLimit(raw: number): number {
  if (!Number.isFinite(raw)) return DEFAULT_HELP_USEFUL_TOP_LIMIT;
  return Math.min(MAX_HELP_USEFUL_TOP_LIMIT, Math.max(1, Math.round(raw)));
}

export function emptyHelpUsefulStatsSnapshot(
  asOf: string = new Date(0).toISOString(),
): HelpUsefulStatsSnapshot {
  return {
    asOf,
    guideCount: 0,
    totalVotes: 0,
    yesVotes: 0,
    noVotes: 0,
    leastHelpful: [],
    mostHelpful: [],
  };
}

export type HelpUsefulRawCount = {
  itemId: string;
  value: string;
  count: number;
};

/**
 * Fold per-(item, value) counts into per-item stats sorted for Ops tables.
 */
export function buildHelpUsefulStatsSnapshot(input: {
  rows: HelpUsefulRawCount[];
  asOf?: string | Date;
  topLimit?: number;
}): HelpUsefulStatsSnapshot {
  const topLimit = clampHelpUsefulTopLimit(
    input.topLimit ?? DEFAULT_HELP_USEFUL_TOP_LIMIT,
  );
  const asOf =
    input.asOf instanceof Date
      ? input.asOf.toISOString()
      : (input.asOf ?? new Date().toISOString());

  const byItem = new Map<string, { yes: number; no: number }>();
  for (const row of input.rows) {
    const itemId = row.itemId?.trim() ?? "";
    if (!itemId) continue;
    const n = Number(row.count);
    if (!Number.isFinite(n) || n <= 0) continue;
    if (row.value !== "yes" && row.value !== "no") continue;
    const bucket = byItem.get(itemId) ?? { yes: 0, no: 0 };
    if (row.value === "yes") bucket.yes += n;
    else bucket.no += n;
    byItem.set(itemId, bucket);
  }

  const stats: HelpUsefulItemStat[] = [];
  let yesVotes = 0;
  let noVotes = 0;
  for (const [itemId, bucket] of byItem) {
    const total = bucket.yes + bucket.no;
    yesVotes += bucket.yes;
    noVotes += bucket.no;
    stats.push({
      itemId,
      yesCount: bucket.yes,
      noCount: bucket.no,
      total,
      noRate: total > 0 ? bucket.no / total : null,
    });
  }

  const leastHelpful = [...stats]
    .filter((s) => s.noCount > 0)
    .sort((a, b) => {
      if (b.noCount !== a.noCount) return b.noCount - a.noCount;
      const ar = a.noRate ?? 0;
      const br = b.noRate ?? 0;
      if (br !== ar) return br - ar;
      if (b.total !== a.total) return b.total - a.total;
      return a.itemId.localeCompare(b.itemId);
    })
    .slice(0, topLimit);

  const mostHelpful = [...stats]
    .filter((s) => s.yesCount > 0)
    .sort((a, b) => {
      if (b.yesCount !== a.yesCount) return b.yesCount - a.yesCount;
      if (b.total !== a.total) return b.total - a.total;
      return a.itemId.localeCompare(b.itemId);
    })
    .slice(0, topLimit);

  return {
    asOf,
    guideCount: stats.length,
    totalVotes: yesVotes + noVotes,
    yesVotes,
    noVotes,
    leastHelpful,
    mostHelpful,
  };
}

export function formatHelpUsefulNoRate(rate: number | null): string {
  if (rate == null || !Number.isFinite(rate)) return "—";
  return `${Math.round(rate * 100)}\u00a0%`;
}
