/**
 * Haushalt dashboard hero (2026-12-21, mockup E): the numbers
 * behind the two flow bars and the plan gauge, kept out of the component
 * so they can be checked on their own.
 */

/** The half ring ends at 125 % of the plan, so a small overspend shows. */
export const BRIDGE_HOUSEHOLD_GAUGE_CAP = 1.25;

export type BridgeHouseholdHeroPlan = {
  planned: number;
  /** Spent as a share of plan, unclamped (1.04 = 104 %). */
  share: number;
  /** Where the plan ends on the ring (0–1). */
  planMark: number;
  /** Money past the plan; 0 within plan. */
  over: number;
  /** Money still free in the plan; 0 at or over plan. */
  room: number;
};

export type BridgeHouseholdHeroModel = {
  /** Einnahmen bar, 0–100 of the larger of the two flows. */
  incomePct: number;
  /** Ausgaben bar, 0–100 of the larger of the two flows. */
  spendPct: number;
  plan: BridgeHouseholdHeroPlan | null;
};

function magnitude(value: number | null | undefined): number {
  return value != null && Number.isFinite(value) ? Math.abs(value) : 0;
}

export function bridgeHouseholdHeroModel(input: {
  income: number;
  spend: number;
  planned?: number | null;
}): BridgeHouseholdHeroModel {
  const income = magnitude(input.income);
  const spend = magnitude(input.spend);
  const largest = Math.max(income, spend);
  const pct = (value: number) => (largest > 0 ? (value / largest) * 100 : 0);

  const planned = magnitude(input.planned);
  if (planned <= 0) {
    return { incomePct: pct(income), spendPct: pct(spend), plan: null };
  }
  const cap = BRIDGE_HOUSEHOLD_GAUGE_CAP;
  const share = spend / planned;
  return {
    incomePct: pct(income),
    spendPct: pct(spend),
    plan: {
      planned,
      share,
      planMark: 1 / cap,
      over: Math.max(spend - planned, 0),
      room: Math.max(planned - spend, 0),
    },
  };
}

export type BridgeHouseholdHeroArc = {
  key: string;
  /** 0 = gold … tail tint, as on the website's household book. */
  tone: number;
  /** Start on the ring (0–1). */
  start: number;
  /** Length on the ring (0–1). */
  length: number;
  /** Exact category spend in base currency when available. */
  amount?: number;
};

export type BridgeHouseholdHeroArcs = {
  /** The categories, end to end, largest first, up to what was spent. */
  parts: BridgeHouseholdHeroArc[];
  /** Green: what is still free in the plan, from the spending to the mark. */
  room: { start: number; length: number } | null;
  /** Hatched: the spending past the plan mark. */
  over: { start: number; length: number } | null;
  planMark: number;
};

/**
 * The website's household-book ring (categories in gold shades, the free
 * part in green), drawn on the dashboard's longer ring: it runs to 125 %
 * with a mark where the plan ends, so an overspend shows as its own,
 * hatched stretch (2026-12-21: „too white“, adapt that chart).
 */
export function bridgeHouseholdHeroArcs(
  gauge: {
    share: number;
    end: number;
    parts: ReadonlyArray<{
      key: string;
      start: number;
      length: number;
      tone: number;
      amount?: number;
    }>;
  },
  cap = BRIDGE_HOUSEHOLD_GAUGE_CAP,
): BridgeHouseholdHeroArcs {
  const share = Number.isFinite(gauge.share) ? Math.max(gauge.share, 0) : 0;
  const planMark = 1 / cap;
  const spent = Math.min(share, cap) / cap;
  const scale = gauge.end > 0 ? spent / gauge.end : 0;
  const parts = gauge.parts
    .map((part) => ({
      key: part.key,
      tone: part.tone,
      start: part.start * scale,
      length: part.length * scale,
      ...(part.amount !== undefined ? { amount: part.amount } : {}),
    }))
    .filter((part) => part.length > 0);
  return {
    parts,
    room:
      share < 1 && planMark - spent > 0
        ? { start: spent, length: planMark - spent }
        : null,
    over:
      share > 1 && spent - planMark > 0
        ? { start: planMark, length: spent - planMark }
        : null,
    planMark,
  };
}

/**
 * Saldo tone, as the rest of the app (2026-12-21: red?): an open
 * month stays ink, a minus mid-month is often timing (the salary is still
 * to come); a closed month takes Vermögen's gain / loss tones. Hidden
 * amounts carry no tone.
 */
export function bridgeHouseholdNetTone(input: {
  net: number;
  monthClosed: boolean;
  amountsHidden: boolean;
}): "gain" | "loss" | undefined {
  if (input.amountsHidden || !input.monthClosed) return undefined;
  if (!Number.isFinite(input.net) || input.net === 0) return undefined;
  return input.net > 0 ? "gain" : "loss";
}
