/** Client-safe household-contract types, status machine, and copy keys. */

import { isLoanEligibleOther } from "@/lib/captain/accounts/illiquid-shared";
import { isCashAccountType } from "@/lib/captain/accounts/logbook-defaults-shared";
import { normalizeBudgetCategory } from "@/lib/captain/budget/budget-categories-shared";
import { numberFormatLocale } from "@/lib/i18n/config";

export const CONTRACT_STATUSES = [
  "suggested",
  "active",
  "paused",
  "ended",
  "rejected",
] as const;

export type ContractStatus = (typeof CONTRACT_STATUSES)[number];

export const CONTRACT_CADENCES = [
  "weekly",
  "monthly",
  "quarterly",
  "yearly",
  "irregular",
] as const;

export type ContractCadence = (typeof CONTRACT_CADENCES)[number];

export const CONTRACT_SOURCES = ["rule", "pattern", "user", "ask"] as const;

export type ContractSource = (typeof CONTRACT_SOURCES)[number];

export const CONTRACT_KINDS = [
  "rent",
  "utility",
  "telecom",
  "insurance",
  "membership",
  "streaming",
  "loan",
  "other",
] as const;

export type ContractKind = (typeof CONTRACT_KINDS)[number];

export const CONTRACT_NAV_HREF = "/budget/contracts";

export const CONTRACT_HELP_HREF = "/help?item=household-contracts";

/** Dual-read leftover — never show ciphertext as a headline. */
const BOOK_CIPHER_PREFIX = "enc:book:v1:";

export function isHiddenContractField(
  value: string | null | undefined,
): boolean {
  return Boolean(value?.startsWith(BOOK_CIPHER_PREFIX));
}

/** List / Ask headline. Ciphertext and empty fall back. */
export function visibleContractName(
  name: string | null | undefined,
  fallback = "",
): string {
  const trimmed = name?.trim() ?? "";
  if (!trimmed || isHiddenContractField(trimmed)) return fallback;
  return trimmed;
}

export type ContractEvidenceBooking = {
  id: string;
  date: string;
  payee: string;
  amount: number;
  flow: "income" | "expense";
};

/** Newest linked booking. Same day, the larger absolute amount wins. */
export function newestEvidenceBooking<
  T extends { date: string; amount: number },
>(bookings: readonly T[]): T | null {
  if (bookings.length === 0) return null;
  let best = bookings[0];
  if (!best) return null;
  for (const row of bookings) {
    if (row.date > best.date) {
      best = row;
      continue;
    }
    if (
      row.date === best.date &&
      Math.abs(row.amount) > Math.abs(best.amount)
    ) {
      best = row;
    }
  }
  return best;
}

/** "Apple · 2,99" — the bookings keep the merchant match after a rename. */
export function contractSplitDisplayName(
  displayName: string,
  amount: number,
  formatLocale: string,
): string {
  const base = displayName.trim();
  const amountLabel = new Intl.NumberFormat(numberFormatLocale(formatLocale), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(amount));
  const next = base ? `${base} · ${amountLabel}` : amountLabel;
  return next.length > 200 ? next.slice(0, 200).trim() : next;
}

/** True when the typed contract amount and a booking are different cents. */
export function contractAmountDiffersFromBooking(
  entered: number | null | undefined,
  bookingAmount: number,
): boolean {
  if (entered == null || !Number.isFinite(entered)) return false;
  if (!Number.isFinite(bookingAmount)) return false;
  return (
    Math.round(Math.abs(entered) * 100) !==
    Math.round(Math.abs(bookingAmount) * 100)
  );
}

export type HouseholdContractRow = {
  id: string;
  userId: string;
  displayName: string;
  category: string | null;
  lastAmount: number | null;
  currency: string;
  cadence: ContractCadence;
  source: ContractSource;
  confidence: number | null;
  status: ContractStatus;
  rejectKey: string | null;
  kind: ContractKind | null;
  startDate: string | null;
  minimumTermUntil: string | null;
  noticePeriodDays: number | null;
  noticeBy: string | null;
  nextRenewal: string | null;
  /** Present only after dual-read; never send to Ask / logs. */
  hasCustomerNumber: boolean;
  paymentAccountId: string | null;
  /** Loan-eligible `other` this installment belongs to. Not the paying Giro. */
  linkedLoanAccountId: string | null;
  notes: string | null;
  monthlyEquivalent: number | null;
  evidenceTransactionIds: string[];
  evidenceBookings: ContractEvidenceBooking[];
  /** Newest booking on the account of the last debit. Only on the list. */
  accountBookedUntil?: string | null;
  /** A newer debit of the same payee that no contract holds. Only on the list. */
  laterPayeeDebitIso?: string | null;
  createdAt: string;
  updatedAt: string;
};

export function isContractStatus(value: string): value is ContractStatus {
  return (CONTRACT_STATUSES as readonly string[]).includes(value);
}

export function isContractCadence(value: string): value is ContractCadence {
  return (CONTRACT_CADENCES as readonly string[]).includes(value);
}

export function isContractSource(value: string): value is ContractSource {
  return (CONTRACT_SOURCES as readonly string[]).includes(value);
}

export function isContractKind(value: string): value is ContractKind {
  return (CONTRACT_KINDS as readonly string[]).includes(value);
}

/** Scanner / add-manual may insert these; paused / ended / rejected are transitions. */
export const CONTRACT_CREATE_STATUSES = ["suggested", "active"] as const;

export type ContractCreateStatus = (typeof CONTRACT_CREATE_STATUSES)[number];

export function isContractCreateStatus(
  value: string,
): value is ContractCreateStatus {
  return (CONTRACT_CREATE_STATUSES as readonly string[]).includes(value);
}

/** A split child keeps the parent's status, including paused. */
export function contractSplitChildStatus(
  parent: ContractStatus,
): "suggested" | "active" | "paused" | null {
  if (parent === "suggested" || parent === "active" || parent === "paused") {
    return parent;
  }
  return null;
}

/** Corrupt stored status must not count as active. */
export function coerceStoredContractStatus(value: string): ContractStatus {
  return isContractStatus(value) ? value : "ended";
}

/** Corrupt stored cadence must not annualize as monthly. */
export function coerceStoredContractCadence(value: string): ContractCadence {
  return isContractCadence(value) ? value : "irregular";
}

/**
 * Vertragsnummer write. Blank input never clears an on-file number — omit
 * (`undefined`). Typed replacement is the trimmed string.
 */
export function customerNumberPatchValue(input: {
  typed: string;
  hasCustomerNumber: boolean;
}): string | undefined {
  const trimmed = input.typed.trim();
  if (trimmed) return trimmed;
  return undefined;
}

export function parseContractStatus(
  value: string | null | undefined,
): ContractStatus | null {
  const trimmed = value?.trim();
  if (!trimmed || !isContractStatus(trimmed)) return null;
  return trimmed;
}

export function parseContractCadence(
  value: string | null | undefined,
): ContractCadence | null {
  const trimmed = value?.trim();
  if (!trimmed || !isContractCadence(trimmed)) return null;
  return trimmed;
}

export function parseContractKind(
  value: string | null | undefined,
): ContractKind | null {
  const trimmed = value?.trim();
  if (!trimmed || !isContractKind(trimmed)) return null;
  return trimmed;
}

/**
 * 1:1 household-category → obligation kind.
 * Rent, utilities, insurance, and debt repayment name the kind.
 * Subscriptions stay a category: the edit sheet does not ask for a second kind.
 */
export function contractKindFromCategory(
  category: string | null | undefined,
): ContractKind | null {
  const trimmed = (category ?? "").trim();
  if (!trimmed) return null;
  switch (normalizeBudgetCategory(trimmed, "expense")) {
    case "Rent":
      return "rent";
    case "Utilities":
      return "utility";
    case "Insurance":
      return "insurance";
    case "Debt Repayment":
      return "loan";
    default:
      return null;
  }
}

/** Omit kind when the category does not name one, so a stored Abo kind survives the save. */
export function contractFormKindFields(
  derivedKind: ContractKind | null,
): { kind: ContractKind } | Record<string, never> {
  return derivedKind ? { kind: derivedKind } : {};
}

/** Derived kind wins when category already names the obligation. */
export function resolveContractKind(
  category: string | null | undefined,
  chosen: ContractKind | null | undefined,
): ContractKind | null {
  return contractKindFromCategory(category) ?? chosen ?? null;
}

/** Category Subscriptions is the subscription. No second kind on the sheet. */
export function isSubscriptionBudgetCategory(
  category: string | null | undefined,
): boolean {
  const trimmed = (category ?? "").trim();
  if (!trimmed) return false;
  return normalizeBudgetCategory(trimmed, "expense") === "Subscriptions";
}

function resolvedContractKind(
  category: string | null | undefined,
  kind: string | null | undefined,
): ContractKind | null {
  return resolveContractKind(category, parseContractKind(kind));
}

/**
 * Linked loan names the loan this installment belongs to.
 * Show it for kind loan. Also show a link already stored on another kind,
 * so the captain can clear it instead of leaving it on the loan sheet.
 */
export function contractShowsLinkedLoan(input: {
  category: string | null | undefined;
  kind: string | null | undefined;
  linkedLoanAccountId?: string | null;
}): boolean {
  if (resolvedContractKind(input.category, input.kind) === "loan") return true;
  return Boolean(input.linkedLoanAccountId?.trim());
}

/** Leaving kind loan drops the installment link. A link on another kind stays until cleared. */
export function contractDropsLinkedLoanOnKindChange(input: {
  fromCategory: string | null | undefined;
  fromKind: string | null | undefined;
  toCategory: string | null | undefined;
  toKind: string | null | undefined;
}): boolean {
  return (
    resolvedContractKind(input.fromCategory, input.fromKind) === "loan" &&
    resolvedContractKind(input.toCategory, input.toKind) !== "loan"
  );
}

/**
 * Scanner / captain writes. `scan` may only create `suggested`.
 * Paused / ended never auto-revive.
 */
/** Most suggestions one confirm may carry. */
export const CONTRACT_CONFIRM_MAX = 200;

export type ContractTransitionVia = "confirm" | "reject" | "captain" | "scan";

export function canTransitionContractStatus(
  from: ContractStatus,
  to: ContractStatus,
  via: ContractTransitionVia,
): boolean {
  if (from === to) return via === "captain";
  if (via === "scan") return false;
  if (via === "confirm") {
    return from === "suggested" && to === "active";
  }
  if (via === "reject") {
    return from === "suggested" && to === "rejected";
  }
  if (via === "captain") {
    if (from === "suggested") return to === "active" || to === "rejected";
    if (from === "active") return to === "paused" || to === "ended";
    if (from === "paused" || from === "ended") return to === "active";
    if (from === "rejected") return to === "suggested";
    return false;
  }
  return false;
}

export function contractCountsTowardCommitted(status: ContractStatus): boolean {
  return status === "active";
}

/** Payment account on a contract is the Giro that pays it — cash only. */
export function isContractPaymentAccountType(
  accountType: string | null | undefined,
): boolean {
  return isCashAccountType(accountType);
}

/**
 * Value the edit sheet saves for Zahlungskonto.
 * A stored Giro stays until the captain clears it. A known non-cash id
 * still drops off payment (loan migration). An unloaded account list
 * must not blank the field.
 */
export function contractPaymentAccountIdForSave(input: {
  paymentAccountId: string | null | undefined;
  accountsLoaded: boolean;
  accounts: readonly { id: string; accountType: string }[];
}): string {
  const id = input.paymentAccountId?.trim() ?? "";
  if (!id) return "";
  if (!input.accountsLoaded) return id;
  const known = input.accounts.find((row) => row.id === id);
  // Cards pay subscriptions too, so they stay valid payment accounts.
  if (
    !known ||
    known.accountType === "bank_cash" ||
    known.accountType === "credit_card"
  ) {
    return id;
  }
  return "";
}

/**
 * If a loan-eligible `other` was stored as payment account, move it to the
 * linked-loan field. Cash stays on payment. Everything else drops from payment.
 */
export function resolveContractAccountLinks(input: {
  paymentAccountId?: string | null;
  linkedLoanAccountId?: string | null;
  paymentAccountType?: string | null;
  paymentRemoteKind?: string | null;
}): { paymentAccountId: string | null; linkedLoanAccountId: string | null } {
  const payment = input.paymentAccountId?.trim() || null;
  const linked = input.linkedLoanAccountId?.trim() || null;
  if (!payment) {
    return { paymentAccountId: null, linkedLoanAccountId: linked };
  }
  if (isContractPaymentAccountType(input.paymentAccountType)) {
    return { paymentAccountId: payment, linkedLoanAccountId: linked };
  }
  if (
    !linked &&
    isLoanEligibleOther({
      accountType: input.paymentAccountType,
      remoteKind: input.paymentRemoteKind,
    })
  ) {
    return { paymentAccountId: null, linkedLoanAccountId: payment };
  }
  return { paymentAccountId: null, linkedLoanAccountId: linked };
}

/** Active loan-eligible `other` rows, plus the current link if it is inactive. */
export function accountsForContractLoanPicker<
  T extends {
    id: string;
    name: string;
    isActive: boolean;
    accountType: string;
    aisRemoteKind?: string | null;
  },
>(accounts: readonly T[], currentId?: string | null): T[] {
  const current = currentId?.trim() || null;
  return [...accounts]
    .filter((account) => {
      if (
        !isLoanEligibleOther({
          accountType: account.accountType,
          remoteKind: account.aisRemoteKind,
        })
      ) {
        return false;
      }
      return account.isActive || account.id === current;
    })
    .sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    );
}
