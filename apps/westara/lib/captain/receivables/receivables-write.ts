import "server-only";

import { and, eq, sql } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import { isFiatAccountCurrency } from "@/lib/captain/accounts/account-currency-shared";
import { normalizeAccountNotes } from "@/lib/captain/accounts/accounts-settings-shared";
import { encryptHouseholdBookField } from "@/lib/captain/crypto/household-envelope";
import { revalidateFleetBridgeCachesAsync } from "@/lib/captain/fleet/invalidate-fleet-caches";
import { normalizeCurrencyCode } from "@/lib/captain/fx/fx-shared";
import { getCaptainProfile } from "@/lib/captain/profile";
import {
  receivableCountsAsOpen,
  receivableOpenBalance,
  receivableReopenPlan,
  splitReceivablePayment,
} from "@/lib/captain/receivables/receivable-balance-shared";
import { openReceivablesLimit } from "@/lib/captain/receivables/receivable-plan-shared";
import type { ReceivablePlanKind } from "@/lib/captain/receivables/receivable-types-shared";
import { loadReceivableBooks } from "@/lib/captain/receivables/receivables-query";
import {
  accounts,
  receivableEvents,
  receivableTerms,
} from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";
import {
  EntitlementError,
  getUserEntitlements,
} from "@/lib/entitlements/access";
import { hasFeatureAccess } from "@/lib/entitlements/catalog-shared";
import {
  assertLedgerWriteUserId,
  type HouseholdLedgerScope,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import { canWriteHouseholdLedgerRow } from "@/lib/household/ledger-scope-shared";
import { HouseholdWriteAccessError } from "@/lib/household/write-access";

const RECEIVABLE_COLOR = "#a8a29e";
const LABEL_MAX = 32;
const AMOUNT_MAX = 1_000_000_000;

export type ReceivablePlanInput = {
  planKind?: ReceivablePlanKind;
  instalment?: number | null;
  firstDue?: string | null;
  dueDate?: string | null;
  interestRatePa?: number | null;
};

export type CreateReceivableInput = ReceivablePlanInput & {
  label: string;
  amount: number;
  date: string;
  currency?: string | null;
  notes?: string | null;
  includeInTotal?: boolean;
  /** Konten list groups by this Inhaber. Null clears it. */
  ownerLabel?: string | null;
};

export type UpdateReceivableInput = ReceivablePlanInput & {
  label?: string;
  amount?: number;
  date?: string;
  currency?: string | null;
  notes?: string | null;
  includeInTotal?: boolean;
  /** Undefined leaves the stored Inhaber. Null clears it. */
  ownerLabel?: string | null;
};

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function normalizeOwnerLabel(
  value: string | null | undefined,
): string | null | undefined {
  if (value === undefined) return undefined;
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return null;
  if (trimmed.length > 64) {
    throw new DomainError("RECEIVABLE_OWNER", {
      httpStatus: 400,
      message: "Inhaber is too long.",
    });
  }
  return trimmed;
}

function requireLabel(raw: string): string {
  const label = raw.trim();
  if (!label || label.length > LABEL_MAX) {
    throw new DomainError("RECEIVABLE_LABEL", {
      httpStatus: 400,
      message: "A short label is required.",
    });
  }
  return label;
}

function requireAmount(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0 || amount > AMOUNT_MAX) {
    throw new DomainError("RECEIVABLE_AMOUNT", {
      httpStatus: 400,
      message: "Amount must be greater than zero.",
    });
  }
  return Math.round(amount * 100) / 100;
}

function requireDate(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new DomainError("RECEIVABLE_DATE", {
      httpStatus: 400,
      message: "Date is not a calendar day.",
    });
  }
  return value;
}

function optionalDate(value: string | null | undefined): string | null {
  if (value == null || value === "") return null;
  return requireDate(value);
}

function planFields(input: ReceivablePlanInput): {
  planKind: ReceivablePlanKind;
  instalment: string | null;
  firstDue: string | null;
  dueDate: string | null;
  interestRatePa: string | null;
} {
  const planKind = input.planKind ?? "open";
  if (planKind !== "one_off" && planKind !== "monthly" && planKind !== "open") {
    throw new DomainError("RECEIVABLE_PLAN", {
      httpStatus: 400,
      message: "Repayment plan is not recognized.",
    });
  }
  let interest: number | null = null;
  if (input.interestRatePa != null) {
    if (
      !Number.isFinite(input.interestRatePa) ||
      input.interestRatePa < 0 ||
      input.interestRatePa > 100
    ) {
      throw new DomainError("RECEIVABLE_PLAN", {
        httpStatus: 400,
        message: "Interest rate is not a percent.",
      });
    }
    interest = input.interestRatePa === 0 ? null : input.interestRatePa;
  }
  const instalment =
    planKind === "monthly" && input.instalment != null
      ? requireAmount(input.instalment)
      : null;
  return {
    planKind,
    instalment: instalment == null ? null : instalment.toFixed(2),
    firstDue: planKind === "monthly" ? optionalDate(input.firstDue) : null,
    dueDate: planKind === "one_off" ? optionalDate(input.dueDate) : null,
    interestRatePa: interest == null ? null : interest.toFixed(4),
  };
}

function currencyFor(
  raw: string | null | undefined,
  baseCurrency: string,
): string {
  const base = normalizeCurrencyCode(baseCurrency) || "EUR";
  if (!raw?.trim()) return isFiatAccountCurrency(base) ? base : "EUR";
  const code = normalizeCurrencyCode(raw);
  if (!isFiatAccountCurrency(code)) {
    throw new DomainError("RECEIVABLE_CURRENCY", {
      httpStatus: 400,
      message: "Currency is not available.",
    });
  }
  return code;
}

async function assertReceivableAccess(userId: string) {
  const snapshot = await getUserEntitlements(userId);
  if (!hasFeatureAccess(snapshot, "receivables")) {
    throw new EntitlementError(
      "FEATURE_LOCKED",
      "Feature not available on your plan: receivables",
      { feature: "receivables" },
    );
  }
  return openReceivablesLimit(snapshot);
}

async function countOpenReceivables(
  db: CaptainDb,
  userId: string,
): Promise<number> {
  const rows = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(
      and(eq(accounts.userId, userId), eq(accounts.accountType, "receivable")),
    );
  const books = await loadReceivableBooks(
    db,
    rows.map((row) => row.id),
  );
  let open = 0;
  for (const row of rows) {
    const book = books.get(row.id);
    const balance = receivableOpenBalance(
      (book?.events ?? []).map((event) => ({
        kind: event.kind,
        amount: event.amount,
      })),
    );
    if (
      receivableCountsAsOpen({
        closedReason: book?.terms?.closedReason ?? null,
        openBalance: balance,
      })
    ) {
      open += 1;
    }
  }
  return open;
}

async function seal(
  householdId: string | null,
  value: string | null,
): Promise<string | null> {
  if (!value) return null;
  if (!householdId) return value;
  return encryptHouseholdBookField(householdId, value);
}

async function loadOwnedReceivable(
  db: CaptainDb,
  scope: HouseholdLedgerScope,
  accountId: string,
) {
  const [account] = await db
    .select({
      id: accounts.id,
      userId: accounts.userId,
      accountType: accounts.accountType,
      nativeCurrency: accounts.nativeCurrency,
      householdId: accounts.householdId,
    })
    .from(accounts)
    .where(
      and(eq(accounts.id, accountId), eq(accounts.userId, scope.actorUserId)),
    )
    .limit(1);
  if (account?.accountType !== "receivable") {
    throw new DomainError("RECEIVABLE_NOT_FOUND", {
      httpStatus: 404,
      message: "Receivable was not found.",
    });
  }
  if (
    !canWriteHouseholdLedgerRow({
      actorUserId: scope.actorUserId,
      actorRole: scope.role,
      rowUserId: account.userId,
      filter: scope.filter,
    })
  ) {
    throw new HouseholdWriteAccessError();
  }
  return account;
}

export async function createReceivable(
  actorUserId: string,
  input: CreateReceivableInput,
): Promise<{ id: string }> {
  const limit = await assertReceivableAccess(actorUserId);
  const scope = await resolveHouseholdLedgerScope(actorUserId, { kind: "me" });
  const userId = assertLedgerWriteUserId(scope);
  const profile = await getCaptainProfile(actorUserId);
  const label = requireLabel(input.label);
  const amount = requireAmount(input.amount);
  const date = requireDate(input.date);
  const currency = currencyFor(input.currency, profile.baseCurrency);
  const plan = planFields(input);
  const notes = normalizeAccountNotes(input.notes);
  const householdId = scope.householdId;
  const sealedName = await seal(householdId, label);
  const sealedNotes = await seal(householdId, notes);
  if (!sealedName) {
    throw new DomainError("RECEIVABLE_LABEL", {
      httpStatus: 400,
      message: "A short label is required.",
    });
  }
  const id = crypto.randomUUID();
  const created = await withHouseholdLedgerWrite(scope, async (db) => {
    if (limit != null) {
      const openCount = await countOpenReceivables(db, userId);
      if (openCount >= limit) {
        throw new EntitlementError(
          "QUOTA_EXCEEDED",
          "Open receivable limit reached.",
          { feature: "receivables" },
        );
      }
    }
    const [maxRow] = await db
      .select({
        sortOrder: sql<number>`coalesce(max(${accounts.sortOrder}), 0)::int`,
      })
      .from(accounts)
      .where(eq(accounts.userId, userId));
    let slug = `receivable-${id.slice(0, 8)}`;
    const [slugTaken] = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(and(eq(accounts.userId, userId), eq(accounts.slug, slug)))
      .limit(1);
    if (slugTaken) slug = `receivable-${id}`;
    await db.insert(accounts).values({
      id,
      userId,
      householdId,
      name: sealedName,
      slug,
      accountType: "receivable",
      nativeCurrency: currency,
      color: RECEIVABLE_COLOR,
      notes: sealedNotes,
      sortOrder: (maxRow?.sortOrder ?? 0) + 1,
      connectionStatus: "manual",
      purchaseAmount: amount.toFixed(2),
      purchaseDate: date,
      includeInTotal: input.includeInTotal ?? true,
      ownerLabel: normalizeOwnerLabel(input.ownerLabel) ?? null,
    });
    await db.insert(receivableTerms).values({
      accountId: id,
      userId,
      ...plan,
    });
    await db.insert(receivableEvents).values({
      accountId: id,
      userId,
      kind: "payout",
      amount: amount.toFixed(2),
      currency,
      date,
      source: "user",
    });
    return { id };
  });
  await revalidateFleetBridgeCachesAsync(userId);
  return created;
}

export async function updateReceivable(
  actorUserId: string,
  accountId: string,
  input: UpdateReceivableInput,
): Promise<{ id: string }> {
  await assertReceivableAccess(actorUserId);
  const scope = await resolveHouseholdLedgerScope(actorUserId, { kind: "me" });
  const userId = assertLedgerWriteUserId(scope);
  const profile = await getCaptainProfile(actorUserId);
  const plan = input.planKind ? planFields(input) : null;
  const notes =
    input.notes === undefined ? undefined : normalizeAccountNotes(input.notes);
  const label =
    input.label === undefined ? undefined : requireLabel(input.label);
  await withHouseholdLedgerWrite(scope, async (db) => {
    const account = await loadOwnedReceivable(db, scope, accountId);
    const books = await loadReceivableBooks(db, [account.id]);
    const book = books.get(account.id);
    const payouts = (book?.events ?? []).filter(
      (event) => event.kind === "payout",
    );
    const others = (book?.events ?? []).filter(
      (event) => event.kind !== "payout",
    );
    const wantsPayoutEdit =
      input.amount != null || input.date != null || input.currency != null;
    if (wantsPayoutEdit && (payouts.length !== 1 || others.length > 0)) {
      throw new DomainError("RECEIVABLE_PAYOUT_LOCKED", {
        httpStatus: 409,
        message: "Amount stays as recorded after later payments.",
      });
    }
    const sealedName =
      label === undefined ? undefined : await seal(account.householdId, label);
    const sealedNotes =
      notes === undefined ? undefined : await seal(account.householdId, notes);
    const nextCurrency =
      input.currency == null
        ? account.nativeCurrency
        : currencyFor(input.currency, profile.baseCurrency);
    const nextAmount =
      input.amount == null ? null : requireAmount(input.amount);
    const nextDate = input.date == null ? null : requireDate(input.date);
    await db
      .update(accounts)
      .set({
        ...(sealedName ? { name: sealedName } : {}),
        ...(sealedNotes !== undefined ? { notes: sealedNotes } : {}),
        ...(input.includeInTotal !== undefined
          ? { includeInTotal: input.includeInTotal }
          : {}),
        ...(input.ownerLabel !== undefined
          ? { ownerLabel: normalizeOwnerLabel(input.ownerLabel) }
          : {}),
        ...(nextAmount != null
          ? { purchaseAmount: nextAmount.toFixed(2) }
          : {}),
        ...(nextDate ? { purchaseDate: nextDate } : {}),
        nativeCurrency: nextCurrency,
        updatedAt: new Date(),
      })
      .where(and(eq(accounts.id, account.id), eq(accounts.userId, userId)));
    if (plan) {
      await db
        .update(receivableTerms)
        .set({ ...plan, updatedAt: new Date() })
        .where(eq(receivableTerms.accountId, account.id));
    }
    const payout = payouts[0];
    if (payout && wantsPayoutEdit) {
      await db
        .update(receivableEvents)
        .set({
          ...(nextAmount != null ? { amount: nextAmount.toFixed(2) } : {}),
          ...(nextDate ? { date: nextDate } : {}),
          currency: nextCurrency,
        })
        .where(eq(receivableEvents.id, payout.id));
    }
  });
  await revalidateFleetBridgeCachesAsync(userId);
  return { id: accountId };
}

export async function recordReceivablePayment(
  actorUserId: string,
  accountId: string,
  input: { amount: number; date: string; surplusAsInterest?: boolean },
): Promise<{
  repayment: number;
  interest: number;
  openBalance: number;
  currency: string;
}> {
  await assertReceivableAccess(actorUserId);
  const scope = await resolveHouseholdLedgerScope(actorUserId, { kind: "me" });
  const userId = assertLedgerWriteUserId(scope);
  const amount = requireAmount(input.amount);
  const date = requireDate(input.date);
  const result = await withHouseholdLedgerWrite(scope, async (db) => {
    const account = await loadOwnedReceivable(db, scope, accountId);
    const books = await loadReceivableBooks(db, [account.id]);
    const book = books.get(account.id);
    if (book?.terms?.closedReason) {
      throw new DomainError("RECEIVABLE_CLOSED", {
        httpStatus: 409,
        message: "This receivable is already closed.",
      });
    }
    const open = receivableOpenBalance(
      (book?.events ?? []).map((event) => ({
        kind: event.kind,
        amount: event.amount,
      })),
    );
    const split = splitReceivablePayment({
      amount,
      openBalance: open,
      surplusAsInterest: input.surplusAsInterest === true,
    });
    if (split.repayment <= 0 && split.interest <= 0) {
      throw new DomainError("RECEIVABLE_AMOUNT", {
        httpStatus: 400,
        message: "Amount must be greater than zero.",
      });
    }
    if (split.repayment > 0) {
      await db.insert(receivableEvents).values({
        accountId: account.id,
        userId,
        kind: "repayment",
        amount: split.repayment.toFixed(2),
        currency: account.nativeCurrency,
        date,
        source: "user",
      });
    }
    if (split.interest > 0) {
      await db.insert(receivableEvents).values({
        accountId: account.id,
        userId,
        kind: "interest",
        amount: split.interest.toFixed(2),
        currency: account.nativeCurrency,
        date,
        source: "user",
      });
    }
    const nextOpen = Math.max(0, open - split.repayment);
    if (nextOpen <= 0) {
      await db
        .update(receivableTerms)
        .set({
          closedReason: "repaid",
          closedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(receivableTerms.accountId, account.id));
    }
    return {
      repayment: split.repayment,
      interest: split.interest,
      openBalance: nextOpen,
      currency: account.nativeCurrency,
    };
  });
  await revalidateFleetBridgeCachesAsync(userId);
  return result;
}

export async function closeReceivable(
  actorUserId: string,
  accountId: string,
  input: {
    kind: "forgiven" | "written_off";
    amount?: number;
    date?: string;
  },
): Promise<{ amount: number; openBalance: number; closed: boolean }> {
  await assertReceivableAccess(actorUserId);
  const scope = await resolveHouseholdLedgerScope(actorUserId, { kind: "me" });
  const userId = assertLedgerWriteUserId(scope);
  const date = input.date ? requireDate(input.date) : todayIso();
  const result = await withHouseholdLedgerWrite(scope, async (db) => {
    const account = await loadOwnedReceivable(db, scope, accountId);
    const books = await loadReceivableBooks(db, [account.id]);
    const book = books.get(account.id);
    if (book?.terms?.closedReason) {
      throw new DomainError("RECEIVABLE_CLOSED", {
        httpStatus: 409,
        message: "This receivable is already closed.",
      });
    }
    const open = receivableOpenBalance(
      (book?.events ?? []).map((event) => ({
        kind: event.kind,
        amount: event.amount,
      })),
    );
    const requested = input.amount == null ? open : requireAmount(input.amount);
    const amount = Math.min(requested, open);
    if (!(amount > 0)) {
      throw new DomainError("RECEIVABLE_AMOUNT", {
        httpStatus: 400,
        message: "Amount must be greater than zero.",
      });
    }
    const kind = input.kind === "written_off" ? "write_off" : "forgiveness";
    await db.insert(receivableEvents).values({
      accountId: account.id,
      userId,
      kind,
      amount: amount.toFixed(2),
      currency: account.nativeCurrency,
      date,
      source: "user",
    });
    const nextOpen = Math.max(0, open - amount);
    const closed = nextOpen <= 0;
    if (closed) {
      await db
        .update(receivableTerms)
        .set({
          closedReason:
            input.kind === "written_off" ? "written_off" : "forgiven",
          closedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(receivableTerms.accountId, account.id));
    }
    return { amount, openBalance: nextOpen, closed };
  });
  await revalidateFleetBridgeCachesAsync(userId);
  return result;
}

export type ReceivableClosingEvent = {
  id: string;
  kind: string;
  amount: number;
  date: string;
  createdAt?: string | null;
};

/**
 * The mark that closed the loan: the latest event of `dropKind` that brought
 * the running balance to zero, or the latest of that kind when none did.
 * Earlier partial forgiveness or write-off rows stay.
 */
export function receivableClosingEventId(
  events: readonly ReceivableClosingEvent[],
  dropKind: "write_off" | "forgiveness",
): string | null {
  const ordered = [...events].sort((a, b) => {
    const byDate = a.date.localeCompare(b.date);
    if (byDate !== 0) return byDate;
    const byCreated = (a.createdAt ?? "").localeCompare(b.createdAt ?? "");
    if (byCreated !== 0) return byCreated;
    return a.id.localeCompare(b.id);
  });
  let open = 0;
  let closingId: string | null = null;
  for (const event of ordered) {
    const before = open;
    const amount = event.amount;
    if (!Number.isFinite(amount)) continue;
    if (event.kind === "payout") open += amount;
    else if (
      event.kind === "repayment" ||
      event.kind === "forgiveness" ||
      event.kind === "write_off"
    ) {
      open -= amount;
    } else if (event.kind === "adjustment") open += amount;
    if (event.kind === dropKind && before > 0 && open <= 0) {
      closingId = event.id;
    }
  }
  if (closingId) return closingId;
  const ofKind = ordered.filter((event) => event.kind === dropKind);
  return ofKind.at(-1)?.id ?? null;
}

export function receivableBalanceWithoutEvent(
  events: readonly { id: string; kind: string; amount: number }[],
  dropId: string | null,
): number {
  return receivableOpenBalance(
    events
      .filter((event) => event.id !== dropId)
      .map((event) => ({ kind: event.kind, amount: event.amount })),
  );
}

/** Take a write-off or forgiveness mark off. Payments stay. */
export async function reopenReceivable(
  actorUserId: string,
  accountId: string,
): Promise<{ openBalance: number }> {
  const limit = await assertReceivableAccess(actorUserId);
  const scope = await resolveHouseholdLedgerScope(actorUserId, { kind: "me" });
  const userId = assertLedgerWriteUserId(scope);
  const result = await withHouseholdLedgerWrite(scope, async (db) => {
    const account = await loadOwnedReceivable(db, scope, accountId);
    const books = await loadReceivableBooks(db, [account.id]);
    const book = books.get(account.id);
    const eventRows = await db
      .select({
        id: receivableEvents.id,
        kind: receivableEvents.kind,
        amount: receivableEvents.amount,
        date: receivableEvents.date,
        createdAt: receivableEvents.createdAt,
      })
      .from(receivableEvents)
      .where(eq(receivableEvents.accountId, account.id));
    const events = eventRows.map((row) => ({
      id: row.id,
      kind: row.kind,
      amount: Number(row.amount),
      date: row.date,
      createdAt:
        row.createdAt instanceof Date
          ? row.createdAt.toISOString()
          : row.createdAt
            ? String(row.createdAt)
            : null,
    }));
    const plan = receivableReopenPlan({
      closedReason: book?.terms?.closedReason ?? null,
      events: events.map((event) => ({
        kind: event.kind,
        amount: event.amount,
      })),
    });
    if (!plan) {
      throw new DomainError("RECEIVABLE_OPEN", {
        httpStatus: 409,
        message: "Only a written-off or forgiven receivable can be reopened.",
      });
    }
    const closingId = receivableClosingEventId(events, plan.dropKind);
    const openBalance = receivableBalanceWithoutEvent(events, closingId);
    if (openBalance > 0 && limit != null) {
      const openCount = await countOpenReceivables(db, userId);
      if (openCount >= limit) {
        throw new EntitlementError(
          "QUOTA_EXCEEDED",
          "Open receivable limit reached.",
          { feature: "receivables" },
        );
      }
    }
    if (closingId) {
      await db
        .delete(receivableEvents)
        .where(
          and(
            eq(receivableEvents.accountId, account.id),
            eq(receivableEvents.id, closingId),
            eq(receivableEvents.kind, plan.dropKind),
          ),
        );
    }
    await db
      .update(receivableTerms)
      .set({
        closedReason: openBalance <= 0 ? "repaid" : null,
        closedAt: openBalance <= 0 ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(eq(receivableTerms.accountId, account.id));
    return { openBalance };
  });
  await revalidateFleetBridgeCachesAsync(userId);
  return result;
}
