/**
 * Visible-on-screen Ask notes for household contracts.
 * Explain only — no cancel / switch / create_contract kinds.
 */

import {
  monthlyCommittedFromLastSeen,
  yearlyPaymentFromLastSeen,
} from "@/lib/captain/contracts/contracts-committed-shared";
import {
  type ContractKind,
  type HouseholdContractRow,
  visibleContractName,
} from "@/lib/captain/contracts/contracts-shared";

export type ContractsAskScope = "me" | "person" | "all";

export type ContractsAskRow = Pick<
  HouseholdContractRow,
  | "displayName"
  | "status"
  | "cadence"
  | "lastAmount"
  | "currency"
  | "kind"
  | "noticeBy"
  | "category"
  | "monthlyEquivalent"
  | "evidenceBookings"
>;

export function annualizeCommittedFromLastSeen(input: {
  status: HouseholdContractRow["status"];
  cadence: HouseholdContractRow["cadence"];
  lastSeenBase: number | null;
  monthlyEquivalentBase?: number | null;
}): number | null {
  if (monthlyCommittedFromLastSeen(input) == null) return null;
  return yearlyPaymentFromLastSeen(input);
}

export function sumContractsAnnual(rows: readonly ContractsAskRow[]): number {
  let sum = 0;
  for (const row of rows) {
    const annual = annualizeCommittedFromLastSeen({
      status: row.status,
      cadence: row.cadence,
      lastSeenBase: row.lastAmount,
      monthlyEquivalentBase: row.monthlyEquivalent,
    });
    if (annual == null) continue;
    sum += annual;
  }
  return sum;
}

const MS_PER_DAY = 86_400_000;

function evidenceInLookback(
  row: ContractsAskRow,
  todayIso: string | undefined,
  withinDays: number,
): boolean {
  if (!todayIso) return true;
  const bookings = row.evidenceBookings ?? [];
  if (bookings.length === 0) return true;
  const today = Date.parse(`${todayIso}T00:00:00Z`);
  if (!Number.isFinite(today)) return true;
  const start = today - withinDays * MS_PER_DAY;
  return bookings.some((item) => {
    const at = Date.parse(`${item.date}T00:00:00Z`);
    return Number.isFinite(at) && at >= start && at <= today;
  });
}

/** Kinds with two or more visible confirmed/suggested rows. */
export function contractKindOverlap(
  rows: readonly ContractsAskRow[],
  todayIso?: string,
  withinDays = 90,
): Array<{ kind: ContractKind; count: number }> {
  const counts = new Map<ContractKind, number>();
  for (const row of rows) {
    if (row.status !== "active" && row.status !== "suggested") continue;
    if (!row.kind) continue;
    if (!evidenceInLookback(row, todayIso, withinDays)) continue;
    counts.set(row.kind, (counts.get(row.kind) ?? 0) + 1);
  }
  return [...counts.entries()]
    .filter(([, count]) => count >= 2)
    .map(([kind, count]) => ({ kind, count }))
    .sort((a, b) => b.count - a.count || a.kind.localeCompare(b.kind));
}

/** Yearly / legal rows the captain has not typed a notice-by for. */
export function contractsMissingNoticeBy(
  rows: readonly ContractsAskRow[],
): string[] {
  return rows
    .filter((row) => {
      if (row.status !== "active" && row.status !== "suggested") return false;
      if (row.noticeBy) return false;
      return row.cadence === "yearly";
    })
    .map((row) => row.displayName);
}

export function buildContractsAskNotes(input: {
  scope: ContractsAskScope;
  rows: readonly ContractsAskRow[];
  planExpenseAnnual: number | null;
  todayIso?: string;
}): string[] {
  const notes: string[] = [
    `Scope: ${input.scope}`,
    "Household contracts (confirmed and suggested only — explain, never decide).",
    "Do not draft a Kündigung, pick a cheaper insurer, invent dates, or create/cancel/switch a contract.",
  ];
  const overlap = contractKindOverlap(input.rows, input.todayIso);
  if (overlap.length > 0) {
    notes.push(
      `Overlap: ${overlap.map((item) => `${item.kind} × ${item.count}`).join("; ")}.`,
    );
  }
  const missing = contractsMissingNoticeBy(input.rows);
  if (missing.length > 0) {
    notes.push(`Add a notice-by?: ${missing.slice(0, 8).join(", ")}.`);
  }
  const committedAnnual = sumContractsAnnual(input.rows);
  if (committedAnnual > 0) {
    const plan =
      input.planExpenseAnnual != null &&
      Number.isFinite(input.planExpenseAnnual)
        ? ` vs plan expenses €${Math.round(input.planExpenseAnnual)}/year`
        : "";
    notes.push(`Committed €${Math.round(committedAnnual)}/year${plan}.`);
  }
  return notes;
}

export const CONTRACTS_ASK_PAYLOAD_MAX_JSON_CHARS = 6000;

/** Drop whole contracts from the end until JSON fits the model budget. */
export function shrinkContractsAskPayloadJson(
  payload: readonly unknown[],
  maxChars = CONTRACTS_ASK_PAYLOAD_MAX_JSON_CHARS,
): { json: string; shown: number; total: number } {
  const total = payload.length;
  let slice = [...payload];
  while (slice.length > 0) {
    const json = JSON.stringify(slice);
    if (json.length <= maxChars) {
      return { json, shown: slice.length, total };
    }
    slice = slice.slice(0, -1);
  }
  return { json: "[]", shown: 0, total };
}

export function contractsAskPayload(rows: readonly ContractsAskRow[]): Array<{
  name: string;
  status: string;
  cadence: string;
  lastAmount: number | null;
  currency: string;
  kind: string | null;
  noticeBy: string | null;
  category: string | null;
}> {
  return rows
    .filter((row) => row.status === "active" || row.status === "suggested")
    .map((row) => ({
      name: visibleContractName(row.displayName, ""),
      status: row.status,
      cadence: row.cadence,
      lastAmount: row.lastAmount,
      currency: row.currency,
      kind: row.kind,
      noticeBy: row.noticeBy,
      category: row.category,
    }));
}
