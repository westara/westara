/**
 * Credits row on Westara empfehlen.
 * Hidden while the reward promise is off. A held credit (Free or Solo trial)
 * is the row until this household has been granted a month. After a grant,
 * the row shows months this year, and the held-credit line stays beside it.
 */

export type RecommendCreditStatus =
  | { kind: "hidden" }
  | { kind: "pending" }
  | { kind: "none" }
  | { kind: "granted"; months: number; pending: boolean };

export function recommendCreditStatus(input: {
  rewardsEnabled: boolean;
  pending: boolean;
  monthsGranted: number | null | undefined;
}): RecommendCreditStatus {
  if (!input.rewardsEnabled) return { kind: "hidden" };
  const granted = Number.isFinite(input.monthsGranted)
    ? Math.max(0, Math.trunc(input.monthsGranted ?? 0))
    : 0;
  if (granted === 0) {
    return input.pending ? { kind: "pending" } : { kind: "none" };
  }
  return { kind: "granted", months: granted, pending: input.pending };
}

/**
 * Profile-menu figure. A zero is omitted. A held credit with no granted
 * month says pending. Granted months show the count.
 */
export type RecommendMenuFigure =
  | { kind: "granted"; months: number }
  | { kind: "pending" }
  | null;

export function recommendMenuFigure(input: {
  rewardsEnabled: boolean;
  pending: boolean;
  monthsGranted: number | null | undefined;
}): RecommendMenuFigure {
  const credit = recommendCreditStatus(input);
  if (credit.kind === "granted" && credit.months >= 1) {
    return { kind: "granted", months: credit.months };
  }
  if (credit.kind === "pending") return { kind: "pending" };
  return null;
}
