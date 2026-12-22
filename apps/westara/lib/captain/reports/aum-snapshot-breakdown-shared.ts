/** AUM snapshot `breakdown` jsonb — invested vs cash for month identity. */

function money2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export type AumSnapshotBreakdown = {
  refreshedAt: string;
  investedAum: number;
  cashAum: number;
  positionCount: number;
  /** Strategy-sleeve Fonds total baked into `total_aum` that night (base currency). */
  statementAum?: number;
};

function finiteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

export function buildAumSnapshotBreakdown(input: {
  cashAum: number;
  investedAum: number;
  positionCount: number;
  statementAum?: number;
  refreshedAt?: string;
}): AumSnapshotBreakdown {
  const base: AumSnapshotBreakdown = {
    refreshedAt: input.refreshedAt ?? new Date().toISOString(),
    cashAum: money2(input.cashAum),
    investedAum: money2(input.investedAum),
    positionCount: Math.max(0, Math.round(input.positionCount)),
  };
  if (input.statementAum != null && Number.isFinite(input.statementAum)) {
    base.statementAum = Math.max(0, money2(input.statementAum));
  }
  return base;
}

/** Null when the snapshot is legacy (`{ refreshedAt }` only) or malformed. */
export function parseAumSnapshotBreakdown(
  raw: unknown,
): AumSnapshotBreakdown | null {
  if (!raw || typeof raw !== "object") return null;
  const rec = raw as Record<string, unknown>;
  const cashAum = finiteNumber(rec.cashAum);
  const investedAum = finiteNumber(rec.investedAum);
  const positionCount = finiteNumber(rec.positionCount);
  if (cashAum == null || investedAum == null || positionCount == null) {
    return null;
  }
  if (positionCount < 0) return null;
  const statementAum = finiteNumber(rec.statementAum);
  return {
    refreshedAt: typeof rec.refreshedAt === "string" ? rec.refreshedAt : "",
    cashAum: money2(cashAum),
    investedAum: money2(investedAum),
    positionCount: Math.round(positionCount),
    ...(statementAum != null && statementAum >= 0
      ? { statementAum: money2(statementAum) }
      : {}),
  };
}
