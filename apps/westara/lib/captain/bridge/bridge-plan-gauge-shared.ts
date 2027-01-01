/**
 * Übersicht household plan gauge (2026-12-20): the same half ring
 * as the website's household book. The ring is the month's spending plan;
 * the spending categories fill it end to end, largest first, in gold
 * shades; what is still free in the plan closes it in green. Over plan,
 * the categories fill the whole ring scaled down and no green shows.
 */

/** Named categories with their own tone; the rest share the tail tone. */
export const BRIDGE_PLAN_GAUGE_NAMED_TONES = 4;

/** Tone of the grouped tail (smaller categories and unlisted spend). */
export const BRIDGE_PLAN_GAUGE_TAIL_TONE = BRIDGE_PLAN_GAUGE_NAMED_TONES;

/** Key of the grouped tail segment. */
export const BRIDGE_PLAN_GAUGE_TAIL_KEY = "__rest";

export type BridgePlanGaugePart = {
  key: string;
  /** Where the segment starts on the ring (0–1). */
  start: number;
  /** Segment length on the ring (0–1). */
  length: number;
  /** 0 = chart gold … `BRIDGE_PLAN_GAUGE_TAIL_TONE` = the tail tint. */
  tone: number;
  /** Exact category spend in base currency when available (cent-exact hover). */
  amount?: number;
};

export type BridgePlanGauge = {
  /** Spending as a share of the plan, unclamped (1.2 = 120 %). */
  share: number;
  /** Category segments, largest first. */
  parts: BridgePlanGaugePart[];
  /** Where the categories stop on the ring (0–1). */
  end: number;
  /** What is still free in the plan (money), or null at or over plan. */
  room: number | null;
};

export type BuildBridgePlanGaugeInput = {
  expenseActual: number;
  expensePlanned: number;
  /** Category mix of the month's spending, largest first (`weightPct` of all spend). */
  spendGravity: ReadonlyArray<{ category: string; weightPct: number }>;
  /** Exact per-category spend amounts (from `categoryPlan`) for cent-exact hover. */
  categoryActuals?: ReadonlyArray<{ category: string; actual: number }>;
};

/** Below this a segment is not drawn (float noise, 0 % categories). */
const MIN_SEGMENT = 0.0005;

function finiteMagnitude(value: number): number {
  return Number.isFinite(value) ? Math.abs(value) : 0;
}

/**
 * Build the gauge for one month. Null when there is no spending plan: the
 * card then keeps its existing state and shows no ring.
 */
export function buildBridgePlanGauge(
  input: BuildBridgePlanGaugeInput,
): BridgePlanGauge | null {
  const plan = finiteMagnitude(input.expensePlanned);
  if (plan <= 0) return null;
  const spent = finiteMagnitude(input.expenseActual);
  const share = spent / plan;
  /** Ring covered by spending: the share, or the whole ring once over plan. */
  const filled = Math.min(share, 1);

  const weightByKey = new Map<string, { key: string; weight: number }>();
  for (const row of input.spendGravity) {
    const cleanKey = row.category.trim();
    const normKey = cleanKey.toLowerCase();
    const weight = Number.isFinite(row.weightPct)
      ? Math.max(row.weightPct, 0) / 100
      : 0;
    if (!normKey || weight <= 0) continue;
    const prev = weightByKey.get(normKey);
    if (prev) {
      prev.weight += weight;
    } else {
      weightByKey.set(normKey, { key: cleanKey, weight });
    }
  }
  const weights = [...weightByKey.values()].sort((a, b) => b.weight - a.weight);
  const weightSum = weights.reduce((sum, row) => sum + row.weight, 0);

  const signedActualByKey = new Map<string, number>();
  for (const row of input.categoryActuals ?? []) {
    const key = row.category.trim().toLowerCase();
    if (!key || !Number.isFinite(row.actual)) continue;
    signedActualByKey.set(key, (signedActualByKey.get(key) ?? 0) + row.actual);
  }
  const actualByKey = new Map<string, number>();
  for (const [key, value] of signedActualByKey) {
    if (value > 0) actualByKey.set(key, value);
  }

  const slices: {
    key: string;
    weight: number;
    tone: number;
    amount?: number;
  }[] = [];
  let hasTail = false;
  let allNamedKnown = actualByKey.size > 0;
  if (weightSum <= 0) {
    // Spending without a category mix: one gold segment.
    if (filled > 0) {
      slices.push({ key: "__spend", weight: 1, tone: 0 });
    }
  } else {
    // Rounded weights can add up past 100 %; the top list can stop short of it.
    const norm = Math.max(weightSum, 1);
    let tail = Math.max(1 - weightSum, 0);
    weights.forEach((row, index) => {
      if (index < BRIDGE_PLAN_GAUGE_NAMED_TONES) {
        const exact = actualByKey.get(row.key.trim().toLowerCase());
        if (exact === undefined) allNamedKnown = false;
        slices.push({
          key: row.key,
          weight: row.weight / norm,
          tone: index,
          ...(exact !== undefined ? { amount: exact } : {}),
        });
      } else {
        tail += row.weight / norm;
      }
    });
    if (tail > 0) {
      hasTail = true;
      slices.push({
        key: BRIDGE_PLAN_GAUGE_TAIL_KEY,
        weight: tail,
        tone: BRIDGE_PLAN_GAUGE_TAIL_TONE,
      });
    }
  }

  const parts: BridgePlanGaugePart[] = [];
  let at = 0;
  let renderedNamedSum = 0;
  for (const slice of slices) {
    const length = slice.weight * filled;
    if (length < MIN_SEGMENT) continue;
    if (
      slice.key !== BRIDGE_PLAN_GAUGE_TAIL_KEY &&
      slice.key !== "__spend" &&
      slice.amount !== undefined
    ) {
      renderedNamedSum += slice.amount;
    }
    parts.push({
      key: slice.key,
      start: at,
      length,
      tone: slice.tone,
      ...(slice.amount !== undefined ? { amount: slice.amount } : {}),
    });
    at += length;
  }
  if (hasTail && allNamedKnown) {
    const tailPart = parts.find((p) => p.key === BRIDGE_PLAN_GAUGE_TAIL_KEY);
    const remainder = Math.round((spent - renderedNamedSum) * 100) / 100;
    if (tailPart && remainder > 0) {
      tailPart.amount = remainder;
    }
  }
  // Close float drift so the categories end exactly at the spent share.
  const end = parts.length > 0 ? filled : 0;
  const last = parts[parts.length - 1];
  if (last) last.length = Math.max(end - last.start, 0);

  return {
    share,
    parts,
    end,
    room: spent < plan ? plan - spent : null,
  };
}

/**
 * Point on the gauge arc at `fraction` (0 = left end, 1 = right end) for a
 * half ring centred on (cx, cy) with radius r, drawn over the top.
 */
export function bridgePlanGaugePoint(
  fraction: number,
  radius: number,
  cx = 60,
  cy = 60,
): { x: number; y: number } {
  const clamped = Math.min(Math.max(fraction, 0), 1);
  const angle = Math.PI * clamped;
  return {
    x: cx - radius * Math.cos(angle),
    y: cy - radius * Math.sin(angle),
  };
}
