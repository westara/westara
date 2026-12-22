import "server-only";

/**
 * AIS row maintenance shared by connect, complete, and Holen.
 * No Web Form and no Zuweisen.
 */

import { and, desc, eq, inArray, isNotNull, isNull, ne, or } from "drizzle-orm";
import { requireAccountAggregationAdapter } from "@/lib/captain/account-aggregation/account-aggregation";
import {
  aisIdentityNeedsProviderDetails,
  buildAisAccountIdentityPatch,
  normalizeAisIban,
  refreshAisCaptainAccountName,
  usableAisOwnerLabel,
} from "@/lib/captain/bank-ais/bank-ais-account-identity-shared";
import {
  mapConnection,
  revealConnectionHolderNames,
  setCaptainAccountAisStatus,
  updateConnection,
} from "@/lib/captain/bank-ais/bank-ais-connection-store";
import { healAbandonedIncompleteAisConsents } from "@/lib/captain/bank-ais/bank-ais-incomplete-consent";
import {
  aisVendorReadyPollDecision,
  type BankAisConnectionRow,
  bankAisIsInternalLastError,
  bankAisRemotesGluedOntoCashHost,
  bankAisSkippedProductNeedsMap,
  parseBankAisRemoteKind,
  refineAggregationAccountKind,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import { bankAisConnections } from "@/lib/db/domain-schema";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

const AIS_REMOTE_IDENTITY_BACKFILL_CAP = 12;

/** Fill product kind + name on older remotes so the map sheet can tell Giro from savings. */
export async function backfillMissingAisRemoteIdentity(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<void> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return;
  const missing = await withHouseholdLedgerDb(scope, async (db) =>
    db
      .select({
        id: bankAisConnections.id,
        userId: bankAisConnections.userId,
        provider: bankAisConnections.provider,
        providerAccountId: bankAisConnections.providerAccountId,
        remoteKind: bankAisConnections.remoteKind,
      })
      .from(bankAisConnections)
      .where(
        and(
          ledgerUserIdPredicate(bankAisConnections.userId, scope.filterUserIds),
          ne(bankAisConnections.status, "revoked"),
          isNotNull(bankAisConnections.providerAccountId),
          or(
            isNull(bankAisConnections.remoteKind),
            eq(bankAisConnections.remoteKind, ""),
            isNull(bankAisConnections.remoteHolderName),
          ),
        ),
      )
      .orderBy(desc(bankAisConnections.createdAt))
      .limit(AIS_REMOTE_IDENTITY_BACKFILL_CAP),
  );
  if (missing.length === 0) return;

  for (const row of missing) {
    const accountRef = row.providerAccountId?.trim();
    if (!accountRef) continue;
    try {
      const adapter = requireAccountAggregationAdapter(row.provider);
      const details = await adapter.fetchAccountDetails(accountRef, {
        userId: row.userId,
      });
      const storedKind = parseBankAisRemoteKind(row.remoteKind);
      const officialKind =
        parseBankAisRemoteKind(details?.officialKind) ??
        details?.officialKind ??
        null;
      const remoteKind = storedKind ? null : officialKind;
      const remoteDisplayName = details?.displayName?.trim() || null;
      const remoteHolderName = usableAisOwnerLabel(details?.accountHolderName);
      await updateConnection(row.userId, row.id, {
        ...(remoteKind ? { remoteKind } : {}),
        ...(remoteDisplayName ? { remoteDisplayName } : {}),
        remoteHolderName: remoteHolderName ?? "",
      });
    } catch {
      // Vendor lookup is best-effort — map sheet still works with IBAN only.
    }
  }
}

/** Persist list-side heals. Call from connect/sync — never from GET. */

export async function healBankAisConnectionList(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<void> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return;
  await healAbandonedIncompleteAisConsents({
    userIds: scope.filterUserIds,
  }).catch(() => 0);
  const healedAccountIds = await withHouseholdLedgerWrite(scope, async (db) => {
    const listed = await db
      .select()
      .from(bankAisConnections)
      .where(
        ledgerUserIdPredicate(bankAisConnections.userId, scope.filterUserIds),
      );
    const dirty = listed.filter((row) =>
      bankAisIsInternalLastError(row.lastError),
    );
    if (dirty.length > 0) {
      await db
        .update(bankAisConnections)
        .set({ lastError: null, updatedAt: new Date() })
        .where(
          and(
            ledgerUserIdPredicate(
              bankAisConnections.userId,
              scope.filterUserIds,
            ),
            inArray(
              bankAisConnections.id,
              dirty.map((row) => row.id),
            ),
          ),
        );
    }
    const revealed = await revealConnectionHolderNames(
      listed,
      scope.householdId,
    );
    const mapped = revealed.map((row) =>
      mapConnection(
        dirty.some((d) => d.id === row.id) ? { ...row, lastError: null } : row,
      ),
    );
    const gluedIds = new Set(bankAisRemotesGluedOntoCashHost(mapped));
    const reopenSkipIds = new Set(
      mapped
        .filter((row) => bankAisSkippedProductNeedsMap(row))
        .map((row) => row.id),
    );
    if (gluedIds.size > 0 || reopenSkipIds.size > 0) {
      const now = new Date();
      for (const row of mapped) {
        if (!gluedIds.has(row.id) && !reopenSkipIds.has(row.id)) continue;
        const remoteKind = refineAggregationAccountKind(
          row.remoteKind,
          row.remoteDisplayName,
        );
        await db
          .update(bankAisConnections)
          .set({
            ...(gluedIds.has(row.id) ? { accountId: null } : {}),
            ...(reopenSkipIds.has(row.id) ? { lastError: null } : {}),
            remoteKind,
            updatedAt: now,
          })
          .where(
            and(
              ledgerUserIdPredicate(
                bankAisConnections.userId,
                scope.filterUserIds,
              ),
              eq(bankAisConnections.id, row.id),
            ),
          );
      }
    }
    return dirty
      .filter((row) => row.status === "linked" && row.accountId)
      .map((row) => ({
        userId: row.userId,
        accountId: row.accountId as string,
      }));
  });
  await Promise.all(
    healedAccountIds.map((item) =>
      setCaptainAccountAisStatus(item.userId, item.accountId).catch(() => {}),
    ),
  );
}

const AIS_READY_WAIT_MS = 120_000;
const AIS_READY_POLL_MS = 1_500;

/** Poll vendor updateStatus. Transient HTTP errors stay pending. */
export async function waitForAisVendorReady(
  vendorRef: string,
  actor: {
    userId: string;
    provider?: string | null;
    customerIp?: string | null;
  },
): Promise<boolean> {
  const adapter = requireAccountAggregationAdapter(actor.provider);
  const deadline = Date.now() + AIS_READY_WAIT_MS;
  while (Date.now() < deadline) {
    try {
      const view = await adapter.getStatus(vendorRef, actor);
      const decision = aisVendorReadyPollDecision(view);
      if (decision === "ready") return true;
      if (decision === "abort") return false;
    } catch {
      // still importing — keep polling
    }
    await new Promise((resolve) => {
      setTimeout(resolve, AIS_READY_POLL_MS);
    });
  }
  return false;
}

export type AisIdentityRefreshResult = {
  connectionId: string;
  accountId: string | null;
  /** True when IBAN and/or institution were written. */
  updated: boolean;
  fields: Array<"iban" | "institutionName" | "ownerLabel" | "name">;
  skippedReason?:
    | "no_account"
    | "not_linked"
    | "already_complete"
    | "provider_error";
};

/**
 * Best-effort fill empty Captain account identity from an AIS connection.
 * Never overwrites an IBAN / institution the captain already set.
 * @param prefetchedIban optional full IBAN when the caller already fetched details
 */
export async function backfillCaptainAccountFromAisConnection(
  userId: string,
  captainAccountId: string,
  connection: BankAisConnectionRow,
  prefetchedIban?: string | null,
  prefetchedHolder?: string | null,
): Promise<AisIdentityRefreshResult> {
  const base: AisIdentityRefreshResult = {
    connectionId: connection.id,
    accountId: captainAccountId,
    updated: false,
    fields: [],
  };

  const { getAccountsSettings, updateAccountSettings } = await import(
    "@/lib/captain/accounts"
  );
  const accountsList = await getAccountsSettings(userId, { kind: "me" });
  const found = accountsList.find((a) => a.id === captainAccountId);
  if (!found) {
    return { ...base, skippedReason: "no_account" };
  }

  let fullIban = normalizeAisIban(prefetchedIban);
  let holderName = usableAisOwnerLabel(prefetchedHolder);
  let providerError = false;
  const needsDetails = aisIdentityNeedsProviderDetails({
    hasProviderAccount: Boolean(connection.providerAccountId),
    fullIban,
    holderName,
    accountIban: found.iban,
    accountIbanLast4: found.ibanLast4,
    accountOwnerLabel: found.ownerLabel,
  });
  if (needsDetails && connection.providerAccountId) {
    try {
      const adapter = requireAccountAggregationAdapter(connection.provider);
      const details = await adapter.fetchAccountDetails(
        connection.providerAccountId,
        { userId },
      );
      if (!fullIban) fullIban = normalizeAisIban(details?.ibanFull);
      if (!holderName) {
        holderName = usableAisOwnerLabel(details?.accountHolderName);
      }
    } catch {
      providerError = true;
    }
  }

  const patch = buildAisAccountIdentityPatch(
    {
      institutionName: found.institutionName,
      iban: found.iban,
      ibanLast4: found.ibanLast4,
      ownerLabel: found.ownerLabel,
    },
    {
      institutionName: connection.institutionName,
      iban: fullIban,
      ownerLabel: holderName,
    },
  );

  if (patch) {
    try {
      await updateAccountSettings(userId, captainAccountId, patch);
      const fields: Array<"iban" | "institutionName" | "ownerLabel" | "name"> =
        [];
      if (patch.ibanLast4) fields.push("iban");
      if (patch.institutionName) fields.push("institutionName");
      if (patch.ownerLabel) fields.push("ownerLabel");
      base.updated = true;
      base.fields = fields;
    } catch {
      // invalid IBAN from provider — ignore write
      if (providerError || fullIban) {
        base.skippedReason = "provider_error";
      }
    }
  } else if (
    providerError &&
    ((!found.iban?.trim() && !found.ibanLast4?.trim()) ||
      !found.ownerLabel?.trim())
  ) {
    base.skippedReason = "provider_error";
  } else {
    base.skippedReason = "already_complete";
  }

  if (base.skippedReason !== "provider_error") {
    const ownerForName =
      patch?.ownerLabel ?? holderName ?? found.ownerLabel ?? null;
    const storedIban =
      found.iban && !found.iban.startsWith("enc:book:v1:") ? found.iban : null;
    const refreshedName = refreshAisCaptainAccountName({
      currentName: found.name,
      displayName: connection.remoteDisplayName,
      institutionName: patch?.institutionName ?? found.institutionName,
      institutionId: connection.institutionId,
      iban: fullIban ?? storedIban,
      ibanMasked:
        connection.ibanMasked ??
        (found.ibanLast4 ? `····${found.ibanLast4}` : null),
      ownerLabel: ownerForName,
      takenNames: accountsList
        .filter((row) => row.id !== found.id)
        .map((row) => row.name),
    });
    if (refreshedName) {
      try {
        await updateAccountSettings(userId, captainAccountId, {
          name: refreshedName,
        });
        base.updated = true;
        if (!base.fields.includes("name")) base.fields.push("name");
        if (base.skippedReason === "already_complete") {
          base.skippedReason = undefined;
        }
      } catch {
        // duplicate or invalid name — keep the stored one
      }
    }
    await setCaptainAccountAisStatus(userId, captainAccountId);
  }

  return base;
}

/**
 * Refresh identity for one AIS connection → linked Captain account.
 * Safe to call anytime; no-ops when nothing to fill.
 */
