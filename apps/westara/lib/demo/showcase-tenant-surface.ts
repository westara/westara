/**
 * Fonds, Sparziele, and the net-worth tape the Showcase check asserts.
 * No database.
 */

import type { ShowcasePlan, ShowcaseSnapshot } from "./showcase-tenant-types";

const SHOWCASE_GOAL_NAMES = [
  "Notgroschen",
  "Urlaub & Auto",
  "Eigenkapital Wohnung",
] as const;

export function showcaseHouseholdMonthEndCents(
  snapshots: readonly Pick<ShowcaseSnapshot, "owner" | "date" | "totalCents">[],
): number[] {
  const latest = new Map<string, { date: string; totalCents: number }>();
  for (const row of snapshots) {
    const month = row.date.slice(0, 7);
    const key = `${row.owner}|${month}`;
    const prev = latest.get(key);
    if (!prev || row.date >= prev.date) {
      latest.set(key, { date: row.date, totalCents: row.totalCents });
    }
  }
  const sums = new Map<string, number>();
  for (const [key, row] of latest) {
    const month = key.slice(key.indexOf("|") + 1);
    sums.set(month, (sums.get(month) ?? 0) + row.totalCents);
  }
  return [...sums.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([, cents]) => cents);
}

/** Funds, goals, and a net-worth tape that is not one repeated month. */
export function showcaseSurfaceProblems(input: {
  fundCount: number;
  goalCount: number;
  monthCents: readonly number[];
}): string[] {
  const problems: string[] = [];
  if (!(input.fundCount > 0)) problems.push("Showcase funds are empty.");
  if (!(input.goalCount > 0))
    problems.push("Showcase savings goals are empty.");
  const months = input.monthCents.filter((value) => Number.isFinite(value));
  const distinct = new Set(months);
  const min = months.length > 0 ? Math.min(...months) : 0;
  const max = months.length > 0 ? Math.max(...months) : 0;
  if (months.length < 2 || distinct.size < 2 || min === max) {
    problems.push("Showcase net-worth history is flat.");
  }
  return problems;
}

/** Plan-side lock: statement Fonds, partial Sparziele, growth with a dip. */
export function showcasePlanSurfaceProblems(plan: ShowcasePlan): string[] {
  const funds = plan.holdings.filter(
    (row) =>
      row.quoteMode === "statement" &&
      row.assetClass === "other" &&
      row.valueCents > 0,
  );
  const monthCents = showcaseHouseholdMonthEndCents(plan.snapshots);
  const problems = showcaseSurfaceProblems({
    fundCount: funds.length,
    goalCount: plan.goals.length,
    monthCents,
  });
  const names = new Set(plan.goals.map((row) => row.name));
  for (const name of SHOWCASE_GOAL_NAMES) {
    if (!names.has(name)) problems.push(`Showcase goal ${name} is missing.`);
  }
  for (const goal of plan.goals) {
    const account = plan.accounts.find((row) => row.key === goal.accountKey);
    const ending = account?.endingCents ?? 0;
    if (!(ending > 0 && ending < goal.targetCents)) {
      problems.push(`Showcase goal ${goal.name} is not partial.`);
    }
  }
  const first = monthCents[0];
  const last = monthCents[monthCents.length - 1];
  const dipped = monthCents.some(
    (value, index) => index > 0 && value < (monthCents[index - 1] ?? value),
  );
  if (
    monthCents.length < 2 ||
    new Set(monthCents).size !== monthCents.length ||
    first == null ||
    last == null ||
    !(last > first) ||
    !dipped
  ) {
    problems.push("Showcase net-worth history does not grow with a dip.");
  }
  return problems;
}
