/** A week of days stays on screen. Older days open in place. */
export const CASH_TAPE_PREVIEW_DAYS = 7;

export type CashTapeFilter = "all" | "in" | "out";

type TapeLike = {
  origin: string;
  signed: number;
};

/** Inflow, outflow, or a note that is not money moving (the plug). */
export function cashTapeBucket(entry: TapeLike): "in" | "out" | "note" {
  if (entry.origin === "plug") return "note";
  if (entry.origin === "opening" || entry.signed > 0) return "in";
  if (entry.signed < 0) return "out";
  return "note";
}

export function cashTapeMatches(
  entry: TapeLike,
  filter: CashTapeFilter,
): boolean {
  if (filter === "all") return true;
  return cashTapeBucket(entry) === filter;
}

/** True when both an inflow and an outflow exist, so a filter is worth showing. */
export function cashTapeHasBothSides(entries: readonly TapeLike[]): boolean {
  let inn = false;
  let out = false;
  for (const entry of entries) {
    const bucket = cashTapeBucket(entry);
    if (bucket === "in") inn = true;
    if (bucket === "out") out = true;
    if (inn && out) return true;
  }
  return false;
}

/**
 * Sum of the day's real movements, in cents then back.
 * A plug is a gap filler, not money that moved.
 */
export function cashTapeDayNet(entries: readonly TapeLike[]): number | null {
  let cents = 0;
  let any = false;
  for (const entry of entries) {
    if (entry.origin === "plug") continue;
    any = true;
    cents += Math.round(entry.signed * 100);
  }
  if (!any) return null;
  return cents / 100;
}

export function cashTapePreviewGroups<T>(
  groups: readonly T[],
  showAll: boolean,
  limit = CASH_TAPE_PREVIEW_DAYS,
): { visible: T[]; hidden: number } {
  if (showAll || groups.length <= limit) {
    return { visible: [...groups], hidden: 0 };
  }
  return {
    visible: groups.slice(0, limit),
    hidden: groups.length - limit,
  };
}
