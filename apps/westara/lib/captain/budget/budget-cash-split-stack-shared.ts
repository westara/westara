/**
 * Portemonnaie S3 F5: undo removes only the most recent Aufteilen step.
 * `steps` is the cumulative count of hand lines after each step, stored on
 * the identity row. A leading 0 means the base state is a pure auto-book
 * (one cash_spent leg, no hand lines). Pure: no DB.
 */

import {
  isBudgetAccountTransferCategory,
  isBudgetCashSpentCategory,
} from "@/lib/captain/budget/budget-categories-shared";

/** A hand line. The transfer rest and the system cash_spent rest are not steps. */
export function isCashSplitHandCategory(category: string): boolean {
  return (
    !isBudgetAccountTransferCategory(category) &&
    !isBudgetCashSpentCategory(category)
  );
}

export type CashSplitHandPart = {
  amount: number;
  category: string;
  notes: string | null;
};

/** Hand lines in leg order. System cash_spent and Kontentransfer are dropped. */
export function cashSplitHandParts(
  legs: readonly {
    amount: number | string;
    category: string | null;
    notes?: string | null;
  }[],
): CashSplitHandPart[] {
  return legs
    .filter((leg) => isCashSplitHandCategory(String(leg.category ?? "")))
    .map((leg) => ({
      amount: Math.abs(Number(leg.amount)),
      category: String(leg.category ?? ""),
      notes: leg.notes ?? null,
    }));
}

/**
 * Steps that match the lines actually there. NULL / inconsistent (e.g. the
 * split was edited in the Budget editor) collapses to one step. A leading 0
 * is kept only when the positive counts still match.
 */
export function normalizeCashSplitSteps(
  steps: readonly number[] | null | undefined,
  lineCount: number,
): number[] {
  const raw = steps ?? [];
  if (lineCount <= 0) {
    return raw.length === 1 && raw[0] === 0 ? [0] : [];
  }
  const leadingAuto = raw[0] === 0;
  const clean = raw.filter((n) => Number.isInteger(n) && n > 0);
  const increasing = clean.every((n, i) => i === 0 || n > (clean[i - 1] ?? 0));
  if (clean.length === 0 || !increasing || clean.at(-1) !== lineCount) {
    return [lineCount];
  }
  return leadingAuto ? [0, ...clean] : clean;
}

/** After a successful append: previous lines + this step's new end. */
export function cashSplitStepsAfterAppend(
  steps: readonly number[] | null | undefined,
  linesBefore: number,
  linesAfter: number,
): number[] {
  const base = normalizeCashSplitSteps(steps, linesBefore);
  return linesAfter > linesBefore ? [...base, linesAfter] : base;
}

/**
 * Steps to store after a sheet split. A replace of a pure auto-book keeps a
 * leading 0 so undo restores that cash_spent leg instead of unsplitting.
 * A replace of an existing hand split extends the stack; it is not stored
 * as the only step.
 */
export function cashSplitStepsForWrite(input: {
  mode: "append" | "replace";
  steps: readonly number[] | null | undefined;
  handLinesBefore: number;
  handLinesAfter: number;
  priorAutoBook: boolean;
}): number[] | null {
  if (input.handLinesAfter <= 0) {
    return input.priorAutoBook ? [0] : null;
  }
  if (input.priorAutoBook && input.handLinesBefore === 0) {
    return [0, input.handLinesAfter];
  }
  const next = cashSplitStepsAfterAppend(
    input.steps,
    input.handLinesBefore,
    input.handLinesAfter,
  );
  return next.length > 0 ? next : null;
}

export type CashSplitUndoPlan =
  | { kind: "none" }
  | { kind: "unsplit" }
  /** Put the pure auto-book (one cash_spent of the full amount) back. */
  | { kind: "restore-auto" }
  | {
      kind: "restore";
      keep: number;
      steps: number[];
      /** cash_spent when the stack sits on an auto-book; otherwise transfer. */
      remainder: "transfer" | "cash_spent";
    };

/** Undo the last step: restore the first `keep` hand lines, the auto-book, or unsplit. */
export function cashSplitUndoPlan(
  steps: readonly number[] | null | undefined,
  lineCount: number,
): CashSplitUndoPlan {
  if (lineCount <= 0) return { kind: "none" };
  const norm = normalizeCashSplitSteps(steps, lineCount);
  const auto = norm[0] === 0;
  const counts = auto ? norm.slice(1) : norm;
  if (counts.length <= 1) {
    return auto ? { kind: "restore-auto" } : { kind: "unsplit" };
  }
  const restCounts = counts.slice(0, -1);
  return {
    kind: "restore",
    keep: restCounts.at(-1) ?? 0,
    steps: auto ? [0, ...restCounts] : restCounts,
    remainder: auto ? "cash_spent" : "transfer",
  };
}
