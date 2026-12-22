/**
 * Verträge list row flags (last debit, price-step badge). Pure, no UI.
 */

import { normalizeBudgetCategory } from "@/lib/captain/budget/budget-categories-shared";
import {
  contractBookingAmountGroups,
  isContractAmountPriceStep,
} from "@/lib/captain/contracts/contracts-evidence-shared";
import {
  type ContractStatus,
  newestEvidenceBooking,
  parseContractKind,
  resolveContractKind,
} from "@/lib/captain/contracts/contracts-shared";
import { contractKindIsLoan } from "@/lib/captain/contracts/loan-obligation-links-shared";

export type ContractRowFlagInput = {
  status: ContractStatus;
  cadence: string;
  lastAmount: number | null;
  monthlyEquivalent?: number | null;
  category: string | null;
  kind: string | null;
  evidenceBookings?: readonly { id?: string; date: string; amount: number }[];
};

const EVIDENCE_DAY = /^\d{4}-\d{2}-\d{2}$/;

function evidenceDay(date: string | null | undefined): string | null {
  const day = date?.trim().slice(0, 10) ?? "";
  return EVIDENCE_DAY.test(day) ? day : null;
}

/** Linked bookings with a real day. That is how often the charge was seen. */
export function contractSeenCount(row: {
  evidenceBookings?: readonly { date: string }[] | null;
}): number {
  let count = 0;
  for (const booking of row.evidenceBookings ?? []) {
    if (evidenceDay(booking.date)) count += 1;
  }
  return count;
}

/** Newest linked booking date (YYYY-MM-DD), if any. */
export function contractLastDebitIso(
  row: Pick<ContractRowFlagInput, "evidenceBookings">,
): string | null {
  const best = newestEvidenceBooking(row.evidenceBookings ?? []);
  return evidenceDay(best?.date);
}

/** Insurance, loans, and pension-style rows never get price-increase highlights. */
export function contractExcludesPriceHighlight(input: {
  category: string | null;
  kind: string | null;
}): boolean {
  const resolved = resolveContractKind(
    input.category,
    parseContractKind(input.kind),
  );
  if (resolved === "insurance" || resolved === "loan") return true;
  if (contractKindIsLoan(input)) return true;
  return contractCategoryLooksLikePension(input.category);
}

function contractCategoryLooksLikePension(
  category: string | null | undefined,
): boolean {
  const raw = (category ?? "").trim();
  if (!raw) return false;
  const normalized = normalizeBudgetCategory(raw, "expense");
  const hay = `${normalized} ${raw}`.toLowerCase();
  return (
    /\bpension\b/.test(hay) ||
    /\brente\b/.test(hay) ||
    /altersvorsorge/.test(hay) ||
    /\briester\b/.test(hay) ||
    /\bbav\b/.test(hay) ||
    /betriebliche\s+alters/.test(hay)
  );
}

/**
 * True when linked bookings show a sustained higher charge than the stored
 * contract amount (price step), excluding insurance / loan / pension rows.
 */
export function contractShowsPriceIncreaseBadge(
  row: ContractRowFlagInput,
): boolean {
  if (row.status !== "active" && row.status !== "suggested") return false;
  if (contractExcludesPriceHighlight(row)) return false;
  const stored = row.lastAmount;
  if (stored == null || !Number.isFinite(stored)) return false;
  const bookings = normalizeEvidenceBookings(row.evidenceBookings ?? []);
  if (bookings.length === 0) return false;

  const contractAbs = Math.abs(stored);
  const groups = contractBookingAmountGroups({
    bookings,
    contractAmount: stored,
    category: row.category,
    kind: parseContractKind(row.kind),
  });

  for (const group of groups) {
    if (group.amount <= contractAbs) continue;
    const groupCents = Math.round(group.amount * 100);
    if (
      isContractAmountPriceStep({
        bookings,
        contractAmount: stored,
        groupCents,
      })
    ) {
      return true;
    }
  }
  return false;
}

function normalizeEvidenceBookings(
  bookings: readonly { id?: string; date: string; amount: number }[],
): { id: string; amount: number; date: string }[] {
  return bookings.map((b, index) => ({
    id: b.id?.trim() || `evidence-${index}`,
    date: b.date,
    amount: b.amount,
  }));
}
