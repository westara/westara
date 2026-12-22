export type AumSeriesRange = "30d" | "90d" | "1y" | "all";

export type AumSeriesPoint = {
  date: string;
  totalAum: number;
  dayChange: number | null;
  dayChangePct: number | null;
  /** Present once the snapshot breakdown stores cash vs invested. */
  cashAum?: number | null;
  investedAum?: number | null;
  /** Strategy-sleeve Fonds total baked into `totalAum` when the snapshot was stored. */
  statementAum?: number | null;
  /** BTC as % of total AUM (0–100). Null on rows that never stored weight. */
  btcWeight?: number | null;
  /** Book cost that night. The wealth line uses it to reject an unmarked mark. */
  totalCost?: number | null;
};

function addNullable(
  a: number | null | undefined,
  b: number | null | undefined,
): number | null {
  if (a == null && b == null) return null;
  return (a ?? 0) + (b ?? 0);
}

/** Only sum when both rows recorded the field; mixed legacy + recorded stays null. */
function addBothPresent(
  a: number | null | undefined,
  b: number | null | undefined,
): number | null {
  if (a == null || b == null) return null;
  return a + b;
}

function mergeBtcWeightPct(
  aPct: number | null | undefined,
  aTotal: number,
  bPct: number | null | undefined,
  bTotal: number,
  outTotal: number,
): number | null {
  const aBtc =
    aPct != null && Number.isFinite(aPct) && aTotal > 0
      ? (aTotal * aPct) / 100
      : null;
  const bBtc =
    bPct != null && Number.isFinite(bPct) && bTotal > 0
      ? (bTotal * bPct) / 100
      : null;
  if (aBtc == null && bBtc == null) return null;
  if (!(outTotal > 0)) return null;
  return (((aBtc ?? 0) + (bBtc ?? 0)) / outTotal) * 100;
}

/** All = marked-value sum per day. Cost is carried beside it, never plotted as wealth. */
export function mergeAumSeriesByDate(
  points: readonly AumSeriesPoint[],
): AumSeriesPoint[] {
  const byDate = new Map<string, AumSeriesPoint>();
  for (const point of points) {
    const existing = byDate.get(point.date);
    if (!existing) {
      byDate.set(point.date, {
        date: point.date,
        totalAum: point.totalAum,
        dayChange: point.dayChange,
        dayChangePct: null,
        cashAum: point.cashAum ?? null,
        investedAum: point.investedAum ?? null,
        statementAum: point.statementAum ?? null,
        btcWeight: point.btcWeight ?? null,
        totalCost: point.totalCost ?? null,
      });
      continue;
    }
    const priorTotal = existing.totalAum;
    const priorWeight = existing.btcWeight;
    existing.totalAum += point.totalAum;
    existing.dayChange = addNullable(existing.dayChange, point.dayChange);
    existing.cashAum = addNullable(existing.cashAum, point.cashAum);
    existing.investedAum = addNullable(existing.investedAum, point.investedAum);
    existing.statementAum = addBothPresent(
      existing.statementAum,
      point.statementAum,
    );
    existing.totalCost = addNullable(existing.totalCost, point.totalCost);
    existing.btcWeight = mergeBtcWeightPct(
      priorWeight,
      priorTotal,
      point.btcWeight ?? null,
      point.totalAum,
      existing.totalAum,
    );
  }

  const merged = [...byDate.values()].sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  for (let i = 1; i < merged.length; i += 1) {
    const prev = merged[i - 1];
    const cur = merged[i];
    if (!prev || !cur || prev.totalAum <= 0) continue;
    cur.dayChangePct = ((cur.totalAum - prev.totalAum) / prev.totalAum) * 100;
  }
  return merged;
}

export const AUM_SERIES_RANGE_LABELS: Record<AumSeriesRange, string> = {
  "30d": "30d",
  "90d": "90d",
  "1y": "1y",
  all: "All",
};
