import "server-only";

import { logger } from "@/lib/logger";

/**
 * Expand a finished bank Web Form into one linked remote row per product.
 */

import { and, eq, like, or } from "drizzle-orm";
import { requireAccountAggregationAdapter } from "@/lib/captain/account-aggregation/account-aggregation";
import { recordAggregationConsentEvent } from "@/lib/captain/account-aggregation/account-aggregation-consent";
import {
  aggregationConnectScopesFromRemoteKinds,
  type ConnectionResult,
} from "@/lib/captain/account-aggregation/account-aggregation-shared";
import { normalizeBanksapiProductCode } from "@/lib/captain/account-aggregation/banksapi-map-shared";
import { finapiShouldInsertAccount } from "@/lib/captain/account-aggregation/finapi-map-shared";
import {
  sanitizeInstitutionLogoUrl,
  usableAisOwnerLabel,
} from "@/lib/captain/bank-ais/bank-ais-account-identity-shared";
import {
  backfillCaptainAccountFromAisConnection,
  backfillMissingAisRemoteIdentity,
  healBankAisConnectionList,
  waitForAisVendorReady,
} from "@/lib/captain/bank-ais/bank-ais-connection-maintain";
import {
  assertBankOpenBanking,
  assertCanWriteLedgerRow,
  listBankAisConnections,
  loadScopedBankAisConnection,
  setCaptainAccountAisStatus,
  stampBankAisVendorCacheReady,
  updateConnection,
} from "@/lib/captain/bank-ais/bank-ais-connection-store";
import { backfillMissingInstitutionLogos } from "@/lib/captain/bank-ais/bank-ais-institution-catalog";
import {
  aisRemoteMayBeTypedAccount,
  ensureCaptainCashAccountForAis,
  fetchAisRemoteDetailsByExternalId,
  findExistingCashForAisIban,
  insertLinkedConnection,
  insertMissingAisRemotes,
  revokeSiblingAisConnections,
} from "@/lib/captain/bank-ais/bank-ais-remote-rows";
import {
  BANK_AIS_ADD_SCOPE_PENDING_PREFIX,
  BANK_AIS_NO_LINKABLE_ACCOUNT,
  type BankAisConnectionRow,
  bankAisAddScopeAfterUserForm,
  bankAisAddScopeNeedsFreshImport,
  bankAisDownloadFailedMarker,
  bankAisHostsReservedForOtherRemotes,
  bankAisIsSameVendorGroup,
  bankAisLastErrorWithoutPendingScopes,
  bankAisLastErrorWithScopeAbsent,
  bankAisNeedsCallbackComplete,
  bankAisShouldAutoCreateSoleRemote,
  bankAisShouldKeepConsentOnCallbackFailure,
  bankAisVendorRef,
  parseBankAisAddScopesPending,
  parseBankAisRemoteKind,
  refineAggregationAccountKind,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import { resolveAisPreferredAccountMode } from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import { withServiceDb } from "@/lib/db";
import { accounts, bankAisConnections } from "@/lib/db/domain-schema";
import {
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import {
  type HouseholdPersonFilter,
  householdPersonWriteFilter,
} from "@/lib/household/ledger-scope-shared";

export async function restoreDurableAisSession(
  userId: string,
  connectionId: string,
  row: { vendorConnectionId?: string | null; requisitionId: string },
): Promise<BankAisConnectionRow> {
  const vendor = bankAisVendorRef(row);
  return updateConnection(userId, connectionId, {
    requisitionId: vendor,
    vendorConnectionId: vendor,
  });
}

/** Drop leftover-type stamps once that cluster exists at this catalog bank. */

async function clearAddScopePendingForImportedScopes(
  userId: string,
  institutionId: string,
  remotes: readonly Pick<
    BankAisConnectionRow,
    "status" | "remoteKind" | "remoteDisplayName"
  >[],
): Promise<void> {
  const bankId = institutionId.trim();
  if (!bankId) return;
  const scopes = aggregationConnectScopesFromRemoteKinds(
    remotes
      .filter((row) => row.status !== "revoked")
      .map((row) => row.remoteKind),
  ).filter((scope) => scope !== "cash");
  if (scopes.length === 0) return;
  const hits = await withServiceDb(async (db) =>
    db
      .select({
        id: bankAisConnections.id,
        lastError: bankAisConnections.lastError,
      })
      .from(bankAisConnections)
      .where(
        and(
          eq(bankAisConnections.userId, userId),
          eq(bankAisConnections.institutionId, bankId),
          or(
            like(
              bankAisConnections.lastError,
              `${BANK_AIS_ADD_SCOPE_PENDING_PREFIX}%`,
            ),
            like(
              bankAisConnections.lastError,
              `%|${BANK_AIS_ADD_SCOPE_PENDING_PREFIX}%`,
            ),
          ),
        ),
      ),
  );
  for (const hit of hits) {
    const next = bankAisLastErrorWithoutPendingScopes(hit.lastError, scopes);
    if (next === (hit.lastError ?? null)) continue;
    await updateConnection(userId, hit.id, { lastError: next });
  }
}

/** Completes or fails a pending connection from an aggregator POST (no session). */

export async function completeBankAisRequisition(
  actorUserId: string,
  connectionId: string,
  options?: {
    createCaptainAccounts?: boolean;
    callbackError?: string | null;
    customerIp?: string | null;
  },
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BankAisConnectionRow[]> {
  await assertBankOpenBanking(actorUserId);
  const viewScope = await resolveHouseholdLedgerScope(
    actorUserId,
    personFilter,
  );
  const createCaptainAccounts = options?.createCaptainAccounts !== false;

  let existing = await loadScopedBankAisConnection(viewScope, connectionId);
  if (!existing) throw new Error("CONNECTION_NOT_FOUND");
  const scope = await resolveHouseholdLedgerScope(
    actorUserId,
    householdPersonWriteFilter(existing.userId),
  );
  assertCanWriteLedgerRow(scope, existing.userId);
  const userId = existing.userId;
  if (existing.status === "revoked") {
    return [existing];
  }
  if (existing.status === "linked" && !bankAisNeedsCallbackComplete(existing)) {
    return [existing];
  }

  const adapter = requireAccountAggregationAdapter(existing.provider);
  const actor = {
    userId,
    provider: existing.provider,
    customerIp: options?.customerIp,
  };
  let session: ConnectionResult;
  try {
    session = await adapter.handleCallback({
      provider: adapter.provider,
      state: existing.requisitionId,
      code: existing.vendorConnectionId,
      error: options?.callbackError,
      actor,
    });
  } catch (err) {
    if (bankAisShouldKeepConsentOnCallbackFailure(existing)) {
      return [await restoreDurableAisSession(userId, connectionId, existing)];
    }
    await updateConnection(userId, connectionId, {
      status: "revoked",
      lastError: null,
    });
    throw err;
  }
  if (session.status === "error") {
    if (bankAisShouldKeepConsentOnCallbackFailure(existing)) {
      return [await restoreDurableAisSession(userId, connectionId, existing)];
    }
    const aborted = await updateConnection(userId, connectionId, {
      status: "revoked",
      lastError: null,
    });
    return [aborted];
  }
  const sameAccess =
    session.status === "active" &&
    Boolean(session.connectionId) &&
    session.connectionId === existing.requisitionId;
  const vendorRef =
    (sameAccess ? session.connectionId : null) || bankAisVendorRef(existing);
  if (
    sameAccess &&
    (session.connectionId !== existing.requisitionId ||
      vendorRef !== existing.vendorConnectionId)
  ) {
    await updateConnection(userId, connectionId, {
      requisitionId: vendorRef,
      vendorConnectionId: vendorRef,
    });
  }
  const chosenBank = session.remoteInstitutionId?.trim() ?? "";
  if (sameAccess && chosenBank && chosenBank !== existing.institutionId) {
    const catalog = adapter.getInstitution
      ? await adapter.getInstitution(chosenBank).catch(() => null)
      : null;
    const savedInstitution = await updateConnection(userId, connectionId, {
      institutionId: chosenBank,
      institutionName: catalog?.name?.trim().slice(0, 200) || null,
      institutionLogoUrl: sanitizeInstitutionLogoUrl(catalog?.logo ?? null),
    });
    // Mapped rows omit userId. Reattach it so `existing` stays a ledger record.
    existing = { ...savedInstitution, userId };
  }
  if (existing.status === "linked") {
    if (session.status !== "active") {
      return [existing];
    }
    const accessExpiresAt = new Date();
    accessExpiresAt.setUTCDate(accessExpiresAt.getUTCDate() + 90);
    try {
      const view = await adapter.getStatus(vendorRef, actor);
      if (view.consentExpiresAt) {
        const parsed = Date.parse(view.consentExpiresAt);
        if (Number.isFinite(parsed)) accessExpiresAt.setTime(parsed);
      }
    } catch {
      // keep 90-day fallback
    }
    const pendingAdds = parseBankAisAddScopesPending(existing.lastError);
    const refreshed = await updateConnection(userId, connectionId, {
      status: "linked",
      lastError: pendingAdds.length > 0 ? existing.lastError : null,
      accessExpiresAt,
    });
    try {
      const ready = await waitForAisVendorReady(vendorRef, actor);
      const expanded = await insertMissingAisRemotes({
        userId,
        origin: refreshed,
        vendorRef,
        actor,
      });
      if (ready) {
        await stampBankAisVendorCacheReady(userId, vendorRef).catch(() => {});
      }
      const rows = expanded.length > 0 ? expanded : [refreshed];
      await clearAddScopePendingForImportedScopes(
        userId,
        refreshed.institutionId,
        rows,
      );
      let absentError = existing.lastError;
      let stampedAbsent = false;
      for (const scope of pendingAdds) {
        if (
          bankAisAddScopeAfterUserForm({
            requested: scope,
            linked: !bankAisAddScopeNeedsFreshImport(scope, rows),
          }) !== "absent"
        ) {
          continue;
        }
        absentError = bankAisLastErrorWithScopeAbsent(absentError, scope);
        stampedAbsent = true;
      }
      if (stampedAbsent) {
        await updateConnection(userId, refreshed.id, {
          lastError: absentError,
        });
      }
      return rows;
    } catch (err) {
      logger.warn("bank_ais.expand_remotes_failed", {
        connectionId,
        message: err instanceof Error ? err.message : "unknown",
      });
      const group = (
        await listBankAisConnections(actorUserId, personFilter)
      ).filter(
        (row) =>
          row.status !== "revoked" && bankAisIsSameVendorGroup(refreshed, row),
      );
      return group.length > 0 ? group : [refreshed];
    }
  }
  const importReady = await waitForAisVendorReady(vendorRef, actor);
  const remoteAccounts = await adapter.listAccounts(vendorRef, actor);
  if (remoteAccounts.length === 0) {
    if (importReady) {
      await stampBankAisVendorCacheReady(userId, vendorRef).catch(() => {});
    }
    return [existing];
  }

  const results: BankAisConnectionRow[] = [];
  let shellUsed = false;
  let existingPreferredOwner: string | null = null;
  let existingPreferredType: string | null = null;
  let preferredStillAvailable = Boolean(existing.accountId?.trim());
  if (existing.accountId) {
    const preferred = await withHouseholdLedgerDb(scope, async (db) => {
      const [row] = await db
        .select({
          ownerLabel: accounts.ownerLabel,
          accountType: accounts.accountType,
        })
        .from(accounts)
        .where(
          and(
            eq(accounts.id, existing.accountId as string),
            eq(accounts.userId, userId),
          ),
        )
        .limit(1);
      return row ?? null;
    });
    existingPreferredOwner = preferred?.ownerLabel ?? null;
    existingPreferredType = preferred?.accountType ?? null;
  }

  const detailsById = await fetchAisRemoteDetailsByExternalId(
    adapter,
    remoteAccounts,
    actor,
  );
  const insertableRemoteCount = remoteAccounts.filter((remote) => {
    const details = detailsById.get(remote.externalId) ?? null;
    return finapiShouldInsertAccount(
      details?.downloadStatus ?? remote.downloadStatus,
    );
  }).length;

  for (let i = 0; i < remoteAccounts.length; i++) {
    const remote = remoteAccounts[i];
    const providerAccountId = remote.externalId;
    let ibanFull: string | null = null;
    let ibanMasked: string | null = remote.ibanMasked;
    let currency = remote.currency.trim().toUpperCase().slice(0, 3) || "EUR";
    let displayName = remote.displayName;
    let remoteKind = parseBankAisRemoteKind(remote.kind) ?? remote.kind;
    let holderName: string | null = remote.accountHolderName ?? null;
    let remoteProductCode = normalizeBanksapiProductCode(remote.productCode);
    const details = detailsById.get(providerAccountId) ?? null;
    if (details) {
      ibanFull = details.ibanFull?.replace(/\s+/g, "").toUpperCase() || null;
      ibanMasked = details.ibanMasked ?? ibanMasked;
      if (details.currency) {
        currency = details.currency.toUpperCase().slice(0, 3);
      }
      if (details.displayName) displayName = details.displayName;
      if (details.kind) remoteKind = details.kind;
      holderName = details.accountHolderName ?? holderName;
      remoteProductCode =
        normalizeBanksapiProductCode(details.productCode) ?? remoteProductCode;
    }
    remoteKind = refineAggregationAccountKind(remoteKind, displayName);
    const downloadStatus = details?.downloadStatus ?? remote.downloadStatus;
    if (!finapiShouldInsertAccount(downloadStatus)) continue;
    const downloadError =
      downloadStatus === "download_failed"
        ? bankAisDownloadFailedMarker(providerAccountId)
        : null;

    let captainAccountId: string | null = null;
    const accountMode = resolveAisPreferredAccountMode({
      preferredAccountId: existing.accountId,
      preferredAccountType: existingPreferredType,
      preferredOwner: existingPreferredOwner,
      remoteKind,
      holderName,
      preferredConsumed: !preferredStillAvailable,
    });
    if (accountMode === "preferred" && existing.accountId) {
      captainAccountId = existing.accountId;
      preferredStillAvailable = false;
      try {
        await backfillCaptainAccountFromAisConnection(
          userId,
          captainAccountId,
          {
            ...existing,
            providerAccountId,
            ibanMasked,
          },
          ibanFull,
          holderName,
        );
      } catch {
        // identity is best-effort — the link still stands
      }
    } else {
      const taken = bankAisHostsReservedForOtherRemotes(results, {
        iban: ibanFull,
        ibanMasked,
        kind: remoteKind,
        holderName,
      });
      captainAccountId = await findExistingCashForAisIban(userId, {
        iban: ibanFull,
        ibanMasked,
        currency,
        kind: remoteKind,
        holderName,
        displayName,
        takenIds: taken,
      });
      if (captainAccountId) {
        await backfillCaptainAccountFromAisConnection(
          userId,
          captainAccountId,
          {
            ...existing,
            providerAccountId,
            ibanMasked,
          },
          ibanFull,
          holderName,
        ).catch(() => {});
      } else if (
        bankAisShouldAutoCreateSoleRemote({
          createCaptainAccounts,
          remoteCount: insertableRemoteCount,
          existingAccountId: existing.accountId,
          kind: remoteKind,
        }) &&
        !(await aisRemoteMayBeTypedAccount(
          userId,
          {
            kind: remoteKind,
            displayName,
            holderName,
            institutionName: existing.institutionName,
            currency,
          },
          taken,
        ))
      ) {
        try {
          captainAccountId = await ensureCaptainCashAccountForAis(userId, {
            institutionName: existing.institutionName,
            institutionId: existing.institutionId,
            displayName,
            ownerLabel: holderName,
            kind: remoteKind,
            iban: ibanFull,
            ibanMasked,
            currency,
            index: i,
            takenIds: taken,
          });
        } catch {
          captainAccountId = null;
        }
      }
    }

    if (!shellUsed) {
      shellUsed = true;
      const updated = await updateConnection(userId, connectionId, {
        status: "linked",
        providerAccountId,
        ibanMasked,
        remoteKind,
        ...(remoteProductCode ? { remoteProductCode } : {}),
        remoteDisplayName: displayName,
        remoteHolderName: usableAisOwnerLabel(holderName) ?? "",
        accountId: captainAccountId,
        lastError: downloadError,
      });
      if (captainAccountId) {
        await revokeSiblingAisConnections(userId, captainAccountId, updated.id);
      }
      await recordAggregationConsentEvent({
        userId,
        connectionId: updated.id,
        event: "linked",
        provider: adapter.provider,
      });
      results.push(updated);
    } else {
      const inserted = await insertLinkedConnection(userId, {
        base: {
          ...existing,
          requisitionId: vendorRef,
          vendorConnectionId: vendorRef,
        },
        providerAccountId,
        ibanMasked,
        remoteKind,
        remoteProductCode,
        remoteDisplayName: displayName,
        remoteHolderName: usableAisOwnerLabel(holderName) ?? "",
        accountId: captainAccountId,
        lastError: downloadError,
      });
      results.push(inserted);
    }
    // Hub status is derived from live remotes — only after accountId is stored.
    if (captainAccountId) {
      await setCaptainAccountAisStatus(userId, captainAccountId).catch(
        () => {},
      );
    }
  }

  if (results.length === 0) {
    const failed = await updateConnection(userId, connectionId, {
      status: "error",
      lastError: BANK_AIS_NO_LINKABLE_ACCOUNT,
    });
    if (importReady) {
      await stampBankAisVendorCacheReady(userId, vendorRef).catch(() => {});
    }
    return [failed];
  }

  await healBankAisConnectionList(actorUserId, personFilter).catch(() => {});
  await backfillMissingInstitutionLogos(actorUserId, personFilter).catch(
    () => {},
  );
  await backfillMissingAisRemoteIdentity(actorUserId, personFilter).catch(
    () => {},
  );
  await clearAddScopePendingForImportedScopes(
    userId,
    existing.institutionId,
    results,
  );
  if (importReady) {
    await stampBankAisVendorCacheReady(userId, vendorRef).catch(() => {});
  }
  return results;
}
