import "server-only";

import { and, eq, sql } from "drizzle-orm";
import { DomainError } from "@/lib/api/domain-error-shared";
import { normalizeAccountNativeCurrency } from "@/lib/captain/accounts/account-currency-shared";
import { normalizeInstitutionName } from "@/lib/captain/accounts/account-iban-shared";
import { loadAccountLinkExtras } from "@/lib/captain/accounts/account-link-extras";
import {
  accountIbanUpdates,
  parseAccountIbanInput,
} from "@/lib/captain/accounts/accounts-settings-iban-write";
import {
  accountSettingsSelect,
  extrasToRowCounts,
  fetchAccountHoldingBreakdowns,
  fetchAccountTransactionStats,
  toSettingsRow,
} from "@/lib/captain/accounts/accounts-settings-map";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import {
  accountTypeAccentColor,
  accountTypeChangeAllowed,
  normalizeAccountNetwork,
  normalizeAccountNotes,
  normalizeExternalRef,
  slugifyAccountName,
  statementBookMarkAllowed,
} from "@/lib/captain/accounts/accounts-settings-shared";
import {
  assertAmountAsOf,
  assertIlliquidAllowsAccountType,
  assertLinkedLoanEligible,
  assertYourValueAsOf,
} from "@/lib/captain/accounts/accounts-settings-write-guards";
import {
  accountTypeColumnClears,
  type IlliquidPhysicalMeta,
  illiquidIncludeInTotalDefault,
  illiquidPhysicalMetaForType,
  illiquidTypeForAccountPatch,
  isIlliquidAccountType,
} from "@/lib/captain/accounts/illiquid-shared";
import { assertRemainingPrincipalAllowed } from "@/lib/captain/accounts/illiquid-write";
import { recordStaffDomainMutation } from "@/lib/captain/audit/domain-mutation-audit";
import { isBankBookAccountName } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import type { AccountType } from "@/lib/captain/core/types";
import {
  encryptHouseholdBookField,
  isBookFieldCiphertext,
  revealRowsAccountBookFields,
} from "@/lib/captain/crypto/household-envelope";
import { revalidateFleetBridgeCachesAsync } from "@/lib/captain/fleet/invalidate-fleet-caches";
import { getCaptainProfile } from "@/lib/captain/profile";
import { accounts, holdings, statementSleeves } from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";
import { ensurePersonalHousehold } from "@/lib/entitlements/household";
import {
  type AccountAttribution,
  normalizeAccountAttribution,
} from "@/lib/household/attribution-shared";
import {
  assertLedgerWriteUserId,
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import {
  canWriteHouseholdLedgerRow,
  type HouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import { HouseholdWriteAccessError } from "@/lib/household/write-access";

export type AccountSettingsPatch = {
  name?: string;
  accountType?: AccountType;
  nativeCurrency?: string;
  ownerLabel?: string | null;
  attribution?: AccountAttribution;
  color?: string;
  isActive?: boolean;
  /**
   * Raw or normalized IBAN; empty/null clears. Throws INVALID_IBAN when invalid.
   * Persists last4 plus the full IBAN, sealed when the household book envelope
   * is configured. With `ibanEntry: "manual"`, one to four characters store
   * only last4 and drop a stored full IBAN.
   */
  iban?: string | null;
  /** Last4 when the compact IBAN is not sent (AIS / file identity backfill). */
  ibanLast4?: string | null;
  /** Set only by the settings routes: the account form accepts last-4-only input. */
  ibanEntry?: "manual";
  /**
   * "Remove IBAN": clears `accounts.iban`, keeps `ibanLast4`. Manual accounts
   * only (409 IBAN_REMOVE_NOT_MANUAL otherwise). Not combined with `iban`.
   */
  removeFullIban?: true;
  institutionName?: string | null;
  externalRef?: string | null;
  network?: string | null;
  notes?: string | null;
  remainingPrincipal?: number | null;
  remainingPrincipalAsOf?: string | null;
  /** Darlehensbetrag (> 0); null clears. Loans only. */
  originalPrincipal?: number | null;
  yourValue?: number | null;
  valueAsOf?: string | null;
  purchaseAmount?: number | null;
  purchaseDate?: string | null;
  includeInTotal?: boolean;
  /** Null clears the override and returns to the guess. */
  savingsAccount?: boolean | null;
  /** End-value depot. Cleared when the type leaves a depot. */
  statementBook?: boolean;
  linkedLoanAccountId?: string | null;
  illiquidMeta?: IlliquidPhysicalMeta | null;
};

export type CreateAccountInput = {
  name: string;
  accountType: AccountType;
  nativeCurrency?: string;
  ownerLabel?: string | null;
  attribution?: AccountAttribution;
  color?: string;
  iban?: string | null;
  /** Set only by the settings route: the account form accepts last-4-only input. */
  ibanEntry?: "manual";
  institutionName?: string | null;
  externalRef?: string | null;
  network?: string | null;
  notes?: string | null;
  remainingPrincipal?: number | null;
  remainingPrincipalAsOf?: string | null;
  /** Darlehensbetrag (> 0); null clears. Loans only. */
  originalPrincipal?: number | null;
  yourValue?: number | null;
  valueAsOf?: string | null;
  purchaseAmount?: number | null;
  purchaseDate?: string | null;
  includeInTotal?: boolean;
  /** Omitted or null leaves the column null so the guess stays in charge. */
  savingsAccount?: boolean | null;
  /** End-value depot. Ignored unless the type is a depot. */
  statementBook?: boolean;
  linkedLoanAccountId?: string | null;
  illiquidMeta?: IlliquidPhysicalMeta | null;
  /** Create-list Portemonnaie. Stored as bank_cash with the flag set. */
  asPortemonnaie?: boolean;
};

function savingsFlagAccountType(accountType: string): boolean {
  return accountType === "bank_cash" || accountType === "bank_portfolio";
}

async function loadStatementBookLockInput(
  db: CaptainDb,
  userId: string,
  accountId: string,
  connectionStatus: string | null,
) {
  const [extras, holdingRows, sleeveRows, txStats] = await Promise.all([
    loadAccountLinkExtras(db, [userId], [accountId]),
    db
      .select({
        positionCount: sql<number>`count(${holdings.id})::int`,
      })
      .from(holdings)
      .where(eq(holdings.accountId, accountId)),
    db
      .select({
        sleeveCount: sql<number>`count(${statementSleeves.id})::int`,
      })
      .from(statementSleeves)
      .where(
        and(
          eq(statementSleeves.accountId, accountId),
          eq(statementSleeves.userId, userId),
        ),
      ),
    fetchAccountTransactionStats(db, [userId], accountId),
  ]);
  const extra = extras.get(accountId);
  return {
    transactionCount: txStats.get(accountId)?.transactionCount ?? 0,
    positionCount: holdingRows[0]?.positionCount ?? 0,
    statementSleeveCount: sleeveRows[0]?.sleeveCount ?? 0,
    connectionStatus,
    liveBookSources: extra?.liveBookSources,
    hasWatchOnly: extra?.hasWatchOnly ?? false,
  };
}

async function resolveUniqueSlug(
  db: CaptainDb,
  userId: string,
  baseSlug: string,
): Promise<string> {
  let slug = baseSlug;
  let suffix = 2;

  while (true) {
    const [existing] = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(and(eq(accounts.userId, userId), eq(accounts.slug, slug)))
      .limit(1);

    if (!existing) return slug;
    slug = `${baseSlug}-${suffix}`;
    suffix += 1;
  }
}

function isPortemonnaieUniqueViolation(err: unknown): boolean {
  let cur: unknown = err;
  for (let i = 0; i < 4 && cur && typeof cur === "object"; i += 1) {
    const row = cur as { code?: string; constraint?: string; cause?: unknown };
    if (row.code === "23505") {
      return (
        row.constraint == null ||
        row.constraint === "accounts_one_portemonnaie_per_member_uidx"
      );
    }
    cur = row.cause;
  }
  return false;
}

async function insertAccountSettingsRow(
  db: CaptainDb,
  userId: string,
  householdId: string,
  input: CreateAccountInput,
  sortOrder: number,
  portfolioBase = "EUR",
): Promise<AccountSettingsRow> {
  const name = input.name.trim();
  const baseSlug = slugifyAccountName(name);
  if (!name || !baseSlug) {
    throw new Error("INVALID_NAME");
  }

  const slug = await resolveUniqueSlug(db, userId, baseSlug);
  const ibanFields = parseAccountIbanInput(input.iban, input.ibanEntry);
  const nativeCurrency = normalizeAccountNativeCurrency(
    input.accountType,
    input.nativeCurrency,
    portfolioBase,
  );
  assertYourValueAsOf({
    yourValue: input.yourValue,
    valueAsOf: input.valueAsOf,
  });
  assertAmountAsOf({
    amount: input.purchaseAmount,
    asOf: input.purchaseDate,
    code: "PURCHASE_DATE_REQUIRED",
  });
  assertAmountAsOf({
    amount: input.remainingPrincipal,
    asOf: input.remainingPrincipalAsOf,
    code: "REMAINING_PRINCIPAL_AS_OF_REQUIRED",
  });
  if (input.yourValue != null && !isIlliquidAccountType(input.accountType)) {
    throw new DomainError("ILLIQUID_FIELDS_NOT_ALLOWED", { httpStatus: 400 });
  }
  if (input.linkedLoanAccountId && !isIlliquidAccountType(input.accountType)) {
    throw new DomainError("ILLIQUID_FIELDS_NOT_ALLOWED", { httpStatus: 400 });
  }
  if (input.remainingPrincipal != null || input.originalPrincipal != null) {
    await assertRemainingPrincipalAllowed(db, userId, input.accountType);
  }
  await assertLinkedLoanEligible(db, userId, input.linkedLoanAccountId);
  const asPortemonnaie = input.asPortemonnaie === true;
  if (asPortemonnaie) {
    if (
      input.accountType !== "bank_cash" ||
      nativeCurrency.toUpperCase() !== "EUR" ||
      isBankBookAccountName(name)
    ) {
      throw new DomainError("PORTEMONNAIE_NOT_CASH", {
        httpStatus: 409,
        message:
          "Choose a cash account that is not a bank book and not connected to open banking.",
      });
    }
    const [other] = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(
        and(
          eq(accounts.userId, userId),
          eq(accounts.isPortemonnaie, true),
          sql`upper(${accounts.nativeCurrency}) = 'EUR'`,
        ),
      )
      .limit(1);
    if (other) {
      throw new DomainError("PORTEMONNAIE_EXISTS", {
        httpStatus: 409,
        message: "This person already has a wallet.",
      });
    }
  }
  const values = {
    userId,
    householdId,
    name,
    slug,
    accountType: input.accountType,
    ownerLabel: input.ownerLabel?.trim() || null,
    attribution: normalizeAccountAttribution(input.attribution),
    nativeCurrency,
    color: accountTypeAccentColor(input.accountType),
    iban: householdId
      ? await encryptHouseholdBookField(householdId, ibanFields.iban)
      : ibanFields.iban,
    ibanLast4: ibanFields.ibanLast4,
    institutionName: normalizeInstitutionName(input.institutionName),
    externalAccountId: normalizeExternalRef(input.externalRef),
    network: normalizeAccountNetwork(input.network),
    notes: householdId
      ? await encryptHouseholdBookField(
          householdId,
          normalizeAccountNotes(input.notes),
        )
      : normalizeAccountNotes(input.notes),
    sortOrder,
    connectionStatus: "manual" as const,
    yourValue: input.yourValue == null ? null : String(input.yourValue),
    valueAsOf: input.valueAsOf ?? null,
    purchaseAmount:
      input.purchaseAmount == null ? null : String(input.purchaseAmount),
    purchaseDate: input.purchaseDate ?? null,
    linkedLoanAccountId: input.linkedLoanAccountId ?? null,
    includeInTotal: isIlliquidAccountType(input.accountType)
      ? (input.includeInTotal ??
        illiquidIncludeInTotalDefault(input.accountType))
      : false,
    ...(input.savingsAccount === true || input.savingsAccount === false
      ? { savingsAccount: input.savingsAccount }
      : {}),
    statementBook:
      input.accountType === "bank_portfolio" && input.statementBook === true,
    illiquidMeta: isIlliquidAccountType(input.accountType)
      ? illiquidPhysicalMetaForType(input.illiquidMeta ?? {}, input.accountType)
      : null,
    remainingPrincipal:
      input.remainingPrincipal == null
        ? null
        : String(input.remainingPrincipal),
    remainingPrincipalAsOf: input.remainingPrincipalAsOf ?? null,
    originalPrincipal:
      input.originalPrincipal == null ? null : String(input.originalPrincipal),
    ...(asPortemonnaie ? { isPortemonnaie: true } : {}),
  };
  const inserted = await db
    .insert(accounts)
    .values(values)
    .returning(accountSettingsSelect)
    .catch((err: unknown): never => {
      if (asPortemonnaie && isPortemonnaieUniqueViolation(err)) {
        throw new DomainError("PORTEMONNAIE_EXISTS", {
          httpStatus: 409,
          message: "This person already has a wallet.",
        });
      }
      throw err;
    });
  const row = inserted[0];
  if (!row) throw new Error("INSERT_FAILED");

  const [revealed] = await revealRowsAccountBookFields([row]);
  return toSettingsRow(revealed ?? row, {
    positionCount: 0,
    btcQuantity: 0,
    xbtQuantity: 0,
    totalValue: 0,
    costBasisBase: 0,
    transactionCount: 0,
    netFlowEur: 0,
  });
}

export type AccountCreateContext = {
  householdId: string;
  portfolioBase: string;
};

/** Household + base currency for an in-transaction create (call before the tx). */
export async function accountCreateContext(
  userId: string,
  accountType: AccountType,
): Promise<AccountCreateContext> {
  const household = await ensurePersonalHousehold(userId);
  const profile = await getCaptainProfile(userId);
  await assertIlliquidAllowsAccountType(userId, accountType);
  return { householdId: household.id, portfolioBase: profile.baseCurrency };
}

/**
 * Insert one account inside the caller's transaction (no audit, no cache
 * bust: the caller does both after commit). Lets a create be rolled back
 * together with a dependent row (Bargeld link race).
 */
export async function insertAccountSettingsInDb(
  db: CaptainDb,
  userId: string,
  context: AccountCreateContext,
  input: CreateAccountInput,
): Promise<AccountSettingsRow> {
  const [orderRow] = await db
    .select({
      maxOrder: sql<number>`coalesce(max(${accounts.sortOrder}), -1)::int`,
    })
    .from(accounts)
    .where(eq(accounts.userId, userId));
  return insertAccountSettingsRow(
    db,
    userId,
    context.householdId,
    input,
    (orderRow?.maxOrder ?? -1) + 1,
    context.portfolioBase,
  );
}

export async function createAccountSettings(
  actorUserId: string,
  input: CreateAccountInput,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<AccountSettingsRow> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  const household = await ensurePersonalHousehold(userId);
  const profile = await getCaptainProfile(userId);
  const portfolioBase = profile.baseCurrency;
  await assertIlliquidAllowsAccountType(userId, input.accountType);

  const created = await withHouseholdLedgerWrite(scope, async (db) => {
    const [orderRow] = await db
      .select({
        maxOrder: sql<number>`coalesce(max(${accounts.sortOrder}), -1)::int`,
      })
      .from(accounts)
      .where(eq(accounts.userId, userId));

    return insertAccountSettingsRow(
      db,
      userId,
      household.id,
      input,
      (orderRow?.maxOrder ?? -1) + 1,
      portfolioBase,
    );
  });

  await recordStaffDomainMutation({
    actorUserId: scope.actorUserId,
    action: "data.account.create",
    entityType: "account",
    entityId: created.id,
    metadata: {
      accountType: created.accountType,
      dataUserId: userId,
    },
  });
  await revalidateFleetBridgeCachesAsync(userId);
  return created;
}

/**
 * Create several accounts in one tenant transaction (atomic shells seed).
 * Empty input is a no-op. Throws INVALID_NAME / INVALID_IBAN like single create.
 */
export async function createAccountSettingsBatch(
  actorUserId: string,
  inputs: readonly CreateAccountInput[],
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<AccountSettingsRow[]> {
  if (inputs.length === 0) return [];

  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  const household = await ensurePersonalHousehold(userId);
  const profile = await getCaptainProfile(userId);
  const portfolioBase = profile.baseCurrency;
  for (const input of inputs) {
    await assertIlliquidAllowsAccountType(userId, input.accountType);
  }

  const created = await withHouseholdLedgerWrite(scope, async (db) => {
    const [orderRow] = await db
      .select({
        maxOrder: sql<number>`coalesce(max(${accounts.sortOrder}), -1)::int`,
      })
      .from(accounts)
      .where(eq(accounts.userId, userId));

    let nextOrder = (orderRow?.maxOrder ?? -1) + 1;
    const rows: AccountSettingsRow[] = [];

    for (const input of inputs) {
      const row = await insertAccountSettingsRow(
        db,
        userId,
        household.id,
        input,
        nextOrder,
        portfolioBase,
      );
      rows.push(row);
      nextOrder += 1;
    }

    return rows;
  });

  if (created.length > 0) {
    await recordStaffDomainMutation({
      actorUserId: scope.actorUserId,
      action: "data.account.bulk_create",
      entityType: "account",
      metadata: {
        createdCount: created.length,
        dataUserId: userId,
      },
    });
  }
  return created;
}

/**
 * Idempotent shell create: one transaction lists existing names then inserts
 * only missing candidates (race-safe vs separate list+create calls).
 *
 * Matching is by account **name** (case-insensitive, collapsed whitespace) so
 * multiple shells of the same type (Giro + Giro 2) can coexist. Callers that
 * need EN/DE/legacy seed aliasing should pre-filter with
 * `starterAccountsToCreate` before invoking this.
 */
export async function ensureAccountShellsByType(
  actorUserId: string,
  candidates: readonly CreateAccountInput[],
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<number> {
  if (candidates.length === 0) return 0;

  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  const household = await ensurePersonalHousehold(userId);
  const profile = await getCaptainProfile(userId);
  const portfolioBase = profile.baseCurrency;
  for (const input of candidates) {
    await assertIlliquidAllowsAccountType(userId, input.accountType);
  }

  const normalizeName = (name: string) =>
    name.trim().replace(/\s+/g, " ").toLowerCase();

  return withHouseholdLedgerWrite(scope, async (db) => {
    const existingRows = await db
      .select({ name: accounts.name })
      .from(accounts)
      .where(eq(accounts.userId, userId));

    const namesPresent = new Set(
      existingRows.map((row) => normalizeName(String(row.name))),
    );

    const toCreate = candidates.filter((input) => {
      const key = normalizeName(input.name);
      return key.length > 0 && !namesPresent.has(key);
    });
    if (toCreate.length === 0) return 0;

    const [orderRow] = await db
      .select({
        maxOrder: sql<number>`coalesce(max(${accounts.sortOrder}), -1)::int`,
      })
      .from(accounts)
      .where(eq(accounts.userId, userId));

    let nextOrder = (orderRow?.maxOrder ?? -1) + 1;
    let created = 0;

    for (const input of toCreate) {
      const key = normalizeName(input.name);
      if (!key || namesPresent.has(key)) continue;

      await insertAccountSettingsRow(
        db,
        userId,
        household.id,
        input,
        nextOrder,
        portfolioBase,
      );
      nextOrder += 1;
      created += 1;
      namesPresent.add(key);
    }

    return created;
  });
}

export async function updateAccountSettings(
  actorUserId: string,
  accountId: string,
  patch: AccountSettingsPatch,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<AccountSettingsRow | null> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return null;

  let rowUserId: string | null = null;
  const updated = await withHouseholdLedgerWrite(scope, async (db) => {
    const [target] = await db
      .select({
        userId: accounts.userId,
        accountType: accounts.accountType,
        connectionStatus: accounts.connectionStatus,
        householdId: accounts.householdId,
        iban: accounts.iban,
        notes: accounts.notes,
        yourValue: accounts.yourValue,
        valueAsOf: accounts.valueAsOf,
        purchaseDate: accounts.purchaseDate,
        statementBook: accounts.statementBook,
        remainingPrincipalAsOf: accounts.remainingPrincipalAsOf,
        linkedLoanAccountId: accounts.linkedLoanAccountId,
        isPortemonnaie: accounts.isPortemonnaie,
      })
      .from(accounts)
      .where(
        and(
          eq(accounts.id, accountId),
          ledgerUserIdPredicate(accounts.userId, scope.filterUserIds),
        ),
      )
      .limit(1);
    if (!target) return null;
    if (
      !canWriteHouseholdLedgerRow({
        actorUserId: scope.actorUserId,
        actorRole: scope.role,
        rowUserId: target.userId,
        filter: scope.filter,
      })
    ) {
      throw new HouseholdWriteAccessError();
    }
    const userId = target.userId;
    rowUserId = userId;
    const touchedIlliquidType = illiquidTypeForAccountPatch({
      storedAccountType: String(target.accountType ?? ""),
      patchAccountType: patch.accountType,
    });
    if (touchedIlliquidType) {
      await assertIlliquidAllowsAccountType(userId, touchedIlliquidType);
    }
    const profile = await getCaptainProfile(userId);
    const portfolioBase = profile.baseCurrency;
    const updates: Partial<typeof accounts.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (patch.name !== undefined) {
      const name = patch.name.trim();
      const baseSlug = slugifyAccountName(name);
      if (!name || !baseSlug) {
        throw new Error("INVALID_NAME");
      }
      // /cash lists no wallet that is named like a bank account.
      if (target.isPortemonnaie && isBankBookAccountName(name)) {
        throw new DomainError("PORTEMONNAIE_NOT_CASH", { httpStatus: 409 });
      }
      updates.name = name;
    }
    if (patch.accountType !== undefined) {
      const extras = await loadAccountLinkExtras(db, [userId], [accountId]);
      const extra = extras.get(accountId);
      const [holdingStats] = await db
        .select({
          positionCount: sql<number>`count(${holdings.id})::int`,
        })
        .from(holdings)
        .where(eq(holdings.accountId, accountId));
      const txStats = await fetchAccountTransactionStats(
        db,
        [userId],
        accountId,
      );
      const allowed = accountTypeChangeAllowed({
        from: String(target.accountType ?? ""),
        to: patch.accountType,
        actualsCount: extra?.actualsCount ?? 0,
        transactionCount: txStats.get(accountId)?.transactionCount ?? 0,
        positionCount: holdingStats?.positionCount ?? 0,
        connectionStatus: target.connectionStatus,
        liveBookSources: extra?.liveBookSources,
        yourValueSet: target.yourValue != null,
        hasLinkedLoan: Boolean(target.linkedLoanAccountId),
      });
      if (!allowed.ok) {
        throw new DomainError("ACCOUNT_TYPE_LOCKED", { httpStatus: 409 });
      }
      await assertIlliquidAllowsAccountType(userId, patch.accountType);
      updates.accountType = patch.accountType;
      // Keep stored color in lockstep with type (ignore free client accents).
      updates.color = accountTypeAccentColor(patch.accountType);
      Object.assign(
        updates,
        accountTypeColumnClears({
          fromType: String(target.accountType ?? ""),
          toType: patch.accountType,
        }),
      );
    }
    if (patch.remainingPrincipal !== undefined) {
      const typeAfter = patch.accountType ?? String(target.accountType ?? "");
      await assertRemainingPrincipalAllowed(db, userId, typeAfter, accountId);
      const nextRemainingAsOf =
        patch.remainingPrincipal == null
          ? null
          : (patch.remainingPrincipalAsOf ??
            target.remainingPrincipalAsOf ??
            null);
      assertAmountAsOf({
        amount: patch.remainingPrincipal,
        asOf: nextRemainingAsOf,
        code: "REMAINING_PRINCIPAL_AS_OF_REQUIRED",
      });
      updates.remainingPrincipal =
        patch.remainingPrincipal == null
          ? null
          : String(patch.remainingPrincipal);
      if (patch.remainingPrincipal == null) {
        updates.remainingPrincipalAsOf = null;
      } else if (patch.remainingPrincipalAsOf !== undefined) {
        updates.remainingPrincipalAsOf = patch.remainingPrincipalAsOf;
      }
    }
    if (patch.originalPrincipal !== undefined) {
      const typeAfter = patch.accountType ?? String(target.accountType ?? "");
      if (patch.originalPrincipal != null) {
        await assertRemainingPrincipalAllowed(db, userId, typeAfter, accountId);
      }
      updates.originalPrincipal =
        patch.originalPrincipal == null
          ? null
          : String(patch.originalPrincipal);
    }
    const typeAfterPatch =
      patch.accountType ?? String(target.accountType ?? "");
    if (patch.yourValue !== undefined) {
      if (patch.yourValue != null && !isIlliquidAccountType(typeAfterPatch)) {
        throw new DomainError("ILLIQUID_FIELDS_NOT_ALLOWED", {
          httpStatus: 400,
        });
      }
      const nextValueAsOf =
        patch.yourValue == null
          ? null
          : (patch.valueAsOf ?? target.valueAsOf ?? null);
      assertYourValueAsOf({
        yourValue: patch.yourValue,
        valueAsOf: nextValueAsOf,
      });
      updates.yourValue =
        patch.yourValue == null ? null : String(patch.yourValue);
      if (patch.yourValue == null) updates.valueAsOf = null;
      else if (patch.valueAsOf !== undefined) {
        updates.valueAsOf = patch.valueAsOf;
      }
    }
    if (patch.purchaseAmount !== undefined) {
      if (
        patch.purchaseAmount != null &&
        !isIlliquidAccountType(typeAfterPatch)
      ) {
        throw new DomainError("ILLIQUID_FIELDS_NOT_ALLOWED", {
          httpStatus: 400,
        });
      }
      const nextPurchaseDate =
        patch.purchaseAmount == null
          ? null
          : (patch.purchaseDate ?? target.purchaseDate ?? null);
      assertAmountAsOf({
        amount: patch.purchaseAmount,
        asOf: nextPurchaseDate,
        code: "PURCHASE_DATE_REQUIRED",
      });
      updates.purchaseAmount =
        patch.purchaseAmount == null ? null : String(patch.purchaseAmount);
      if (patch.purchaseAmount == null) updates.purchaseDate = null;
      else if (patch.purchaseDate !== undefined) {
        updates.purchaseDate = patch.purchaseDate;
      }
    }
    if (
      patch.includeInTotal !== undefined &&
      isIlliquidAccountType(typeAfterPatch)
    ) {
      updates.includeInTotal = patch.includeInTotal;
    }
    if (
      patch.savingsAccount !== undefined &&
      savingsFlagAccountType(typeAfterPatch)
    ) {
      updates.savingsAccount = patch.savingsAccount;
    }
    if (
      patch.statementBook !== undefined ||
      (patch.accountType !== undefined && typeAfterPatch !== "bank_portfolio")
    ) {
      const next =
        typeAfterPatch === "bank_portfolio" &&
        (patch.statementBook ?? target.statementBook) === true;
      const current = target.statementBook === true;
      if (next !== current) {
        const lockInput = await loadStatementBookLockInput(
          db,
          userId,
          accountId,
          target.connectionStatus,
        );
        const allowed = statementBookMarkAllowed({
          next,
          current,
          ...lockInput,
        });
        if (!allowed.ok) {
          throw new DomainError("STATEMENT_BOOK_LOCKED", { httpStatus: 409 });
        }
      }
      updates.statementBook = next;
    }
    if (patch.linkedLoanAccountId !== undefined) {
      if (patch.linkedLoanAccountId && !isIlliquidAccountType(typeAfterPatch)) {
        throw new DomainError("ILLIQUID_FIELDS_NOT_ALLOWED", {
          httpStatus: 400,
        });
      }
      await assertLinkedLoanEligible(
        db,
        userId,
        patch.linkedLoanAccountId,
        accountId,
      );
      updates.linkedLoanAccountId = patch.linkedLoanAccountId;
    }
    if (patch.illiquidMeta !== undefined) {
      if (
        patch.illiquidMeta != null &&
        !isIlliquidAccountType(typeAfterPatch)
      ) {
        throw new DomainError("ILLIQUID_FIELDS_NOT_ALLOWED", {
          httpStatus: 400,
        });
      }
      updates.illiquidMeta = isIlliquidAccountType(typeAfterPatch)
        ? illiquidPhysicalMetaForType(patch.illiquidMeta ?? {}, typeAfterPatch)
        : null;
    }
    if (patch.ownerLabel !== undefined) {
      updates.ownerLabel = patch.ownerLabel?.trim() || null;
    }
    if (patch.attribution !== undefined) {
      updates.attribution = normalizeAccountAttribution(patch.attribution);
    }
    if (patch.nativeCurrency !== undefined) {
      const typeForCurrency =
        patch.accountType ??
        (
          await db
            .select({ accountType: accounts.accountType })
            .from(accounts)
            .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)))
            .limit(1)
        )[0]?.accountType;
      updates.nativeCurrency = normalizeAccountNativeCurrency(
        typeForCurrency ?? undefined,
        patch.nativeCurrency,
        portfolioBase,
      );
    }
    // patch.color ignored — accent is product-owned via account type
    if (patch.isActive !== undefined) updates.isActive = patch.isActive;
    Object.assign(
      updates,
      await accountIbanUpdates(db, { userId, accountId, target, patch }),
    );
    if (patch.institutionName !== undefined) {
      updates.institutionName = normalizeInstitutionName(patch.institutionName);
    }
    if (patch.externalRef !== undefined) {
      updates.externalAccountId = normalizeExternalRef(patch.externalRef);
    }
    if (patch.network !== undefined) {
      updates.network = normalizeAccountNetwork(patch.network);
    }
    if (patch.notes !== undefined) {
      const notes = normalizeAccountNotes(patch.notes);
      updates.notes = target.householdId
        ? await encryptHouseholdBookField(target.householdId, notes)
        : notes;
    }

    if (
      updates.notes === undefined &&
      target.notes &&
      target.householdId &&
      !isBookFieldCiphertext(target.notes)
    ) {
      const sealed = await encryptHouseholdBookField(
        target.householdId,
        target.notes,
      );
      if (sealed && sealed !== target.notes) {
        updates.notes = sealed;
      }
    }

    const [row] = await db
      .update(accounts)
      .set(updates)
      .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)))
      .returning(accountSettingsSelect);

    if (!row) return null;

    const [holdingStats] = await db
      .select({
        positionCount: sql<number>`count(${holdings.id})::int`,
        totalValue: sql<string>`coalesce(sum(${holdings.marketValue}), 0)`,
        costBasisBase: sql<string>`coalesce(sum(coalesce(${holdings.costBasisBase}, ${holdings.costBasis}, 0)), 0)`,
      })
      .from(holdings)
      .where(eq(holdings.accountId, accountId));

    const txStats = await fetchAccountTransactionStats(db, [userId], accountId);
    const tx = txStats.get(accountId);
    const breakdowns = await fetchAccountHoldingBreakdowns(db, [userId]);
    const breakdown = breakdowns.get(accountId);
    const extras = await loadAccountLinkExtras(db, [userId], [accountId]);
    const extra = extras.get(accountId);
    const [revealed] = await revealRowsAccountBookFields([row]);

    return toSettingsRow(revealed ?? row, {
      positionCount: holdingStats?.positionCount ?? 0,
      totalValue: Number(holdingStats?.totalValue ?? 0),
      costBasisBase: Number(holdingStats?.costBasisBase ?? 0),
      transactionCount: tx?.transactionCount ?? 0,
      ...extrasToRowCounts(extra),
      netFlowEur: tx?.netFlowEur ?? 0,
      cashValue: breakdown?.cashValue ?? 0,
      btcValue: breakdown?.btcValue ?? 0,
      xbtValue: breakdown?.xbtValue ?? 0,
      btcQuantity: breakdown?.btcQuantity ?? 0,
      xbtQuantity: breakdown?.xbtQuantity ?? 0,
      equitiesValue: breakdown?.equitiesValue ?? 0,
      cashQuantityBySymbol: breakdown?.cashQuantityBySymbol,
    });
  });

  if (updated) {
    await recordStaffDomainMutation({
      actorUserId: scope.actorUserId,
      action: "data.account.update",
      entityType: "account",
      entityId: updated.id,
      metadata: {
        accountType: updated.accountType,
        dataUserId: rowUserId,
      },
    });
    if (rowUserId) {
      await revalidateFleetBridgeCachesAsync(rowUserId);
    }
  }
  return updated;
}
