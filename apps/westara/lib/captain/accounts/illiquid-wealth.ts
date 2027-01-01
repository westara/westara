import "server-only";

import { and, desc, inArray } from "drizzle-orm";
import {
  composeRemainingPrincipal,
  illiquidEquityAfterFx,
  illiquidHomeLeftOutForMissingFx,
} from "@/lib/captain/accounts/illiquid-net-shared";
import {
  isIlliquidAccountType,
  parseIlliquidPhysicalMeta,
} from "@/lib/captain/accounts/illiquid-shared";
import type { PreciousMetal } from "@/lib/captain/bridge/precious-metal-class-shared";
import { getFxRatesToBase } from "@/lib/captain/fx/fx-service";
import { amountInBaseCurrency } from "@/lib/captain/fx/fx-shared";
import { getCaptainProfile } from "@/lib/captain/profile";
import { getIlliquidEnabled } from "@/lib/captain/profile/user-settings";
import {
  accountStatements,
  accounts,
  bankAisConnections,
} from "@/lib/db/domain-schema";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export type IlliquidWealthContribution = {
  netSum: number;
  contributingCount: number;
  footnotes: Array<{
    accountId: string;
    accountType: string;
    name: string;
    valueAsOf: string | null;
    net: number;
    linkedLoan: boolean;
    /** Precious-metal note. Absent on every other row. */
    metal?: PreciousMetal | null;
    /** `misc` is Other. Absent means precious metal. */
    itemKind?: "misc" | null;
  }>;
  /**
   * Homes left out only because an FX rate is missing.
   * Their linked loans stay out of standalone Restschuld with them.
   */
  fxExcludedHomeIds: string[];
  /**
   * Active Sachwerte with includeInTotal = true and a linked loan that are
   * hidden because the module is off or plan-gated (Free / self-host).
   * Their linked loans stay out of standalone Restschuld.
   */
  hiddenIlliquidIds: string[];
};

function toNumber(raw: string | number | null | undefined): number | null {
  if (raw == null || raw === "") return null;
  const n = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(n) ? n : null;
}

export async function getIlliquidWealthContribution(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<IlliquidWealthContribution> {
  const empty: IlliquidWealthContribution = {
    netSum: 0,
    contributingCount: 0,
    footnotes: [],
    fxExcludedHomeIds: [],
    hiddenIlliquidIds: [],
  };
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return empty;

  const enabled = await getIlliquidEnabled(actorUserId);
  if (!enabled) {
    const hiddenIlliquidIds = await withHouseholdLedgerDb(scope, async (db) => {
      const rows = await db
        .select({
          id: accounts.id,
          accountType: accounts.accountType,
          isActive: accounts.isActive,
          includeInTotal: accounts.includeInTotal,
          linkedLoanAccountId: accounts.linkedLoanAccountId,
        })
        .from(accounts)
        .where(ledgerUserIdPredicate(accounts.userId, scope.filterUserIds));
      return rows
        .filter(
          (row) =>
            row.isActive !== false &&
            isIlliquidAccountType(String(row.accountType)) &&
            row.includeInTotal === true &&
            Boolean(row.linkedLoanAccountId?.trim()),
        )
        .map((row) => row.id);
    });
    return { ...empty, hiddenIlliquidIds };
  }
  const profile = await getCaptainProfile(actorUserId);
  const base = profile.baseCurrency;

  const loaded = await withHouseholdLedgerDb(scope, async (db) => {
    const illiquidRows = await db
      .select({
        id: accounts.id,
        name: accounts.name,
        accountType: accounts.accountType,
        nativeCurrency: accounts.nativeCurrency,
        isActive: accounts.isActive,
        yourValue: accounts.yourValue,
        valueAsOf: accounts.valueAsOf,
        includeInTotal: accounts.includeInTotal,
        linkedLoanAccountId: accounts.linkedLoanAccountId,
        illiquidMeta: accounts.illiquidMeta,
      })
      .from(accounts)
      .where(ledgerUserIdPredicate(accounts.userId, scope.filterUserIds));

    const rows = illiquidRows.filter((row) =>
      isIlliquidAccountType(String(row.accountType)),
    );
    if (rows.length === 0) return null;

    const loanIds = [
      ...new Set(
        rows
          .map((row) => row.linkedLoanAccountId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];

    const loanRows =
      loanIds.length === 0
        ? []
        : await db
            .select({
              id: accounts.id,
              accountType: accounts.accountType,
              nativeCurrency: accounts.nativeCurrency,
              remainingPrincipal: accounts.remainingPrincipal,
            })
            .from(accounts)
            .where(
              and(
                ledgerUserIdPredicate(accounts.userId, scope.filterUserIds),
                inArray(accounts.id, loanIds),
              ),
            );

    const loanById = new Map(loanRows.map((row) => [row.id, row]));

    const aisKinds =
      loanIds.length === 0
        ? []
        : await db
            .select({
              accountId: bankAisConnections.accountId,
              remoteKind: bankAisConnections.remoteKind,
            })
            .from(bankAisConnections)
            .where(
              and(
                ledgerUserIdPredicate(
                  bankAisConnections.userId,
                  scope.filterUserIds,
                ),
                inArray(bankAisConnections.accountId, loanIds),
              ),
            );
    const kindByLoan = new Map<string, string | null>();
    for (const row of aisKinds) {
      if (row.accountId && !kindByLoan.has(row.accountId)) {
        kindByLoan.set(row.accountId, row.remoteKind);
      }
    }

    const statementRows =
      loanIds.length === 0
        ? []
        : await db
            .select({
              accountId: accountStatements.accountId,
              closingBalance: accountStatements.closingBalance,
            })
            .from(accountStatements)
            .where(
              and(
                ledgerUserIdPredicate(
                  accountStatements.userId,
                  scope.filterUserIds,
                ),
                inArray(accountStatements.accountId, loanIds),
              ),
            )
            .orderBy(desc(accountStatements.createdAt));
    const closingByLoan = new Map<string, number | null>();
    for (const row of statementRows) {
      if (row.accountId && !closingByLoan.has(row.accountId)) {
        closingByLoan.set(row.accountId, toNumber(row.closingBalance));
      }
    }

    return { rows, loanRows, loanById, kindByLoan, closingByLoan };
  });
  if (!loaded) return empty;

  const { rows, loanRows, loanById, kindByLoan, closingByLoan } = loaded;
  const currencies = new Set<string>([base]);
  for (const row of rows) {
    currencies.add(String(row.nativeCurrency ?? base).toUpperCase());
  }
  for (const loan of loanRows) {
    currencies.add(String(loan.nativeCurrency ?? base).toUpperCase());
  }
  const rates = await getFxRatesToBase([...currencies], base);

  let netSum = 0;
  let contributingCount = 0;
  const footnotes: IlliquidWealthContribution["footnotes"] = [];
  const fxExcludedHomeIds: string[] = [];

  for (const row of rows) {
    const loanId = row.linkedLoanAccountId;
    const loan = loanId ? loanById.get(loanId) : undefined;
    const remoteKind = loanId ? (kindByLoan.get(loanId) ?? null) : null;
    const remaining = composeRemainingPrincipal({
      linked: Boolean(loanId),
      loanSource: remoteKind === "loan" ? "ais" : loan ? "manual" : null,
      statementClosingBalance: loanId
        ? (closingByLoan.get(loanId) ?? null)
        : null,
      remainingPrincipal: loan?.remainingPrincipal ?? null,
    });
    const yourNative = toNumber(row.yourValue);
    const yourCurrency = String(row.nativeCurrency ?? base);
    const loanCurrency = loan ? String(loan.nativeCurrency ?? base) : null;
    const yourBase = amountInBaseCurrency(
      yourNative,
      yourCurrency,
      base,
      rates,
    );
    const remainingBase =
      remaining.kind === "known" && loanCurrency
        ? amountInBaseCurrency(remaining.amount, loanCurrency, base, rates)
        : null;

    const net = illiquidEquityAfterFx({
      moduleEnabled: true,
      isActive: row.isActive,
      includeInTotal: row.includeInTotal,
      yourNative,
      yourCurrency,
      remaining,
      loanCurrency,
      baseCurrency: base,
      rates,
    });
    if (!net.contribute) {
      if (
        illiquidHomeLeftOutForMissingFx({
          moduleEnabled: true,
          isActive: Boolean(row.isActive),
          includeInTotal: row.includeInTotal === true,
          yourNative,
          yourCurrency,
          yourValueBase: yourBase,
          baseCurrency: base,
          loanNativeCurrency: loanCurrency,
          remainingKnown: remaining.kind === "known",
          remainingBase,
        })
      ) {
        fxExcludedHomeIds.push(row.id);
      }
      continue;
    }
    netSum += net.net;
    contributingCount += 1;
    const meta = parseIlliquidPhysicalMeta(row.illiquidMeta);
    footnotes.push({
      accountId: row.id,
      accountType: String(row.accountType),
      name: row.name,
      valueAsOf: row.valueAsOf,
      net: net.net,
      linkedLoan: Boolean(loanId),
      metal: meta.metal ?? null,
      itemKind: meta.itemKind ?? null,
    });
  }

  return {
    netSum,
    contributingCount,
    footnotes,
    fxExcludedHomeIds,
    hiddenIlliquidIds: [],
  };
}
