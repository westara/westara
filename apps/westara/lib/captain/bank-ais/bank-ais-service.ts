import "server-only";

import { and, eq, inArray, ne } from "drizzle-orm";
import { requireAccountAggregationAdapter } from "@/lib/captain/account-aggregation/account-aggregation";
import { aggregationVendorCallbackOutcome } from "@/lib/captain/account-aggregation/account-aggregation-schemas-shared";
import { normalizeBanksapiProductCode } from "@/lib/captain/account-aggregation/banksapi-map-shared";
import { applyAccountMerge } from "@/lib/captain/accounts/account-merge";
import { usableAisOwnerLabel } from "@/lib/captain/bank-ais/bank-ais-account-identity-shared";
import {
  resolveBankAisVendorCallbackAction,
  verifyBankAisCallbackSignature,
} from "@/lib/captain/bank-ais/bank-ais-callback-guard";
import {
  assertBankOpenBanking,
  assertCanWriteLedgerRow,
  findBankAisConnectionForVendorCallback,
  listBankAisConnections,
  loadScopedBankAisConnection,
  setCaptainAccountAisStatus,
  updateConnection,
} from "@/lib/captain/bank-ais/bank-ais-connection-store";
import { bankAisVendorRevokeIsGone } from "@/lib/captain/bank-ais/bank-ais-disconnect-shared";
import { backfillMissingInstitutionLogos } from "@/lib/captain/bank-ais/bank-ais-institution-catalog";
import { suggestAisMapLinksWithGrok } from "@/lib/captain/bank-ais/bank-ais-map-suggest-grok";
import {
  type AisMapGrokSuggestion,
  applyAisMapGrokSuggestions,
  buildAisMapSuggestCandidates,
  buildAisMapSuggestRemotes,
} from "@/lib/captain/bank-ais/bank-ais-map-suggest-shared";
import {
  BANK_AIS_MAP_SKIPPED,
  type BankAisConnectionRow,
  bankAisAccountHasLiveRemote,
  bankAisHostsReservedForOtherRemotes,
  bankAisIsSameVendorGroup,
  bankAisNeedsCallbackComplete,
  bankAisShouldKeepConsentOnCallbackFailure,
  bankAisVendorGroupRowsForDisconnect,
  bankAisVendorRef,
  isBankAisConnectionStatus,
  normalizeAisMergeDropIds,
  refineAggregationAccountKind,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  accountCanAppearInBankAisMap,
  accountCanHostBankAis,
  buildBankAisMapDraftWithCash,
} from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import { getCaptainDisplayIdentity } from "@/lib/captain/profile";
import { withServiceDbTransaction, withUserDb } from "@/lib/db";
import { auditLog, bankAisConnections } from "@/lib/db/domain-schema";
import { authSecret } from "@/lib/env";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import { logger } from "@/lib/logger";

export {
  assertBankOpenBanking,
  type BankAisConnectionRecord,
  findBankAisConnectionById,
  findBankAisConnectionByVendorSession,
  findBankAisConnectionForVendorCallback,
  getBankAisPlatformStatus,
  listBankAisConnections,
  loadBankAisPlatformStatus,
  loadScopedBankAisConnection,
  mapConnection,
  mapStoredBankAisConnection,
  setBankAisVendorUpdateTask,
  setCaptainAccountAisStatus,
  stampBankAisVendorCacheReady,
  updateConnection,
  userHasBankOpenBanking,
} from "@/lib/captain/bank-ais/bank-ais-connection-store";

import {
  completeBankAisRequisition,
  restoreDurableAisSession,
} from "@/lib/captain/bank-ais/bank-ais-complete";
import {
  type AisIdentityRefreshResult,
  backfillCaptainAccountFromAisConnection,
} from "@/lib/captain/bank-ais/bank-ais-connection-maintain";
import {
  assertTypedLinkCurrencies,
  ensureCaptainCashAccountForAis,
  markBankAisConnectionsRevoked,
  revokeSiblingAisConnections,
} from "@/lib/captain/bank-ais/bank-ais-remote-rows";

export { completeBankAisRequisition } from "@/lib/captain/bank-ais/bank-ais-complete";
export {
  type AisIdentityRefreshResult,
  backfillCaptainAccountFromAisConnection,
  backfillMissingAisRemoteIdentity,
  healBankAisConnectionList,
  waitForAisVendorReady,
} from "@/lib/captain/bank-ais/bank-ais-connection-maintain";
export {
  listInstitutionsForCountry,
  listInstitutionVariety,
} from "@/lib/captain/bank-ais/bank-ais-institution-list";
export {
  startBankAisReauth,
  startBankAisRequisition,
} from "@/lib/captain/bank-ais/bank-ais-requisition";

export { backfillMissingInstitutionLogos };

export type BankAisVendorCallbackResult = {
  handled: boolean;
  userId?: string;
  connectionId?: string;
  rows?: BankAisConnectionRow[];
};

export async function handleBankAisVendorCallback(input: {
  connectionId?: string | null;
  vendorSessionId?: string | null;
  vendorStatus?: string | null;
  signature?: string | null;
  sessionUserId?: string | null;
}): Promise<BankAisVendorCallbackResult> {
  const found = await findBankAisConnectionForVendorCallback(input);
  if (!found) return { handled: false };

  const status = isBankAisConnectionStatus(found.status)
    ? found.status
    : "error";
  const outcome = aggregationVendorCallbackOutcome(input.vendorStatus);
  const action = resolveBankAisVendorCallbackAction({
    outcome,
    needsCallbackComplete: bankAisNeedsCallbackComplete({
      status,
      requisitionId: found.requisitionId,
      vendorConnectionId: found.vendorConnectionId,
    }),
    failureAuthorized:
      outcome === "failed" &&
      ((input.sessionUserId != null && input.sessionUserId === found.userId) ||
        verifyBankAisCallbackSignature(
          found.connectionId,
          input.signature,
          authSecret(),
        )),
  });
  if (action === "noop") {
    if (outcome === "failed") {
      logger.warn("bank_ais.vendor_callback_failure_ignored", {
        connectionId: found.connectionId.slice(0, 8),
      });
    }
    return {
      handled: true,
      userId: found.userId,
      connectionId: found.connectionId,
    };
  }
  if (action === "fail") {
    const keep = bankAisShouldKeepConsentOnCallbackFailure({
      status,
      vendorConnectionId: found.vendorConnectionId,
    });
    const row = keep
      ? await restoreDurableAisSession(found.userId, found.connectionId, {
          vendorConnectionId: found.vendorConnectionId,
          requisitionId: found.requisitionId,
        })
      : await updateConnection(found.userId, found.connectionId, {
          status: "revoked",
          lastError: null,
        });
    return {
      handled: true,
      userId: found.userId,
      connectionId: found.connectionId,
      rows: [row],
    };
  }

  const rows = await completeBankAisRequisition(
    found.userId,
    found.connectionId,
  );
  return {
    handled: true,
    userId: found.userId,
    connectionId: found.connectionId,
    rows,
  };
}

export async function refreshBankAisAccountIdentity(
  actorUserId: string,
  connectionId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<AisIdentityRefreshResult> {
  await assertBankOpenBanking(actorUserId);

  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const connection = await loadScopedBankAisConnection(scope, connectionId);
  if (!connection) throw new Error("CONNECTION_NOT_FOUND");
  const userId = connection.userId;

  if (!connection.accountId) {
    return {
      connectionId,
      accountId: null,
      updated: false,
      fields: [],
      skippedReason: "no_account",
    };
  }
  if (connection.status !== "linked" && connection.status !== "pending") {
    return {
      connectionId,
      accountId: connection.accountId,
      updated: false,
      fields: [],
      skippedReason: "not_linked",
    };
  }

  return backfillCaptainAccountFromAisConnection(
    userId,
    connection.accountId,
    connection,
  );
}

/**
 * Refresh identity for every connection that has a Captain account link.
 */
export async function refreshAllBankAisAccountIdentities(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<AisIdentityRefreshResult[]> {
  await assertBankOpenBanking(actorUserId);
  const connections = await listBankAisConnections(actorUserId, personFilter);
  const results: AisIdentityRefreshResult[] = [];
  for (const c of connections) {
    if (!c.accountId) continue;
    if (c.status === "revoked") continue;
    try {
      results.push(
        await refreshBankAisAccountIdentity(actorUserId, c.id, personFilter),
      );
    } catch (err) {
      results.push({
        connectionId: c.id,
        accountId: c.accountId,
        updated: false,
        fields: [],
        skippedReason: "provider_error",
      });
      void err;
    }
  }
  return results;
}

/** Link or unlink a Captain accounts hub row. */
export async function linkBankAisToCaptainAccount(
  actorUserId: string,
  connectionId: string,
  captainAccountId: string | null,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BankAisConnectionRow> {
  await assertBankOpenBanking(actorUserId);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);

  const connection = await loadScopedBankAisConnection(scope, connectionId);
  if (!connection) throw new Error("CONNECTION_NOT_FOUND");
  assertCanWriteLedgerRow(scope, connection.userId);
  const userId = connection.userId;

  const remoteKind = refineAggregationAccountKind(
    connection.remoteKind,
    connection.remoteDisplayName,
  );

  if (captainAccountId) {
    const { getAccountsSettings } = await import("@/lib/captain/accounts");
    const accountsList = await getAccountsSettings(actorUserId, {
      kind: "person",
      userId,
    });
    const found = accountsList.find((a) => a.id === captainAccountId);
    if (!found) throw new Error("CAPTAIN_ACCOUNT_NOT_FOUND");
    if (!accountCanHostBankAis(found.accountType, remoteKind)) {
      throw new Error("CAPTAIN_ACCOUNT_NOT_FOUND");
    }
  }

  const previousAccountId = connection.accountId;
  if (captainAccountId) {
    const listed = await listBankAisConnections(actorUserId, personFilter);
    const group = bankAisVendorGroupRowsForDisconnect(connection, listed, {
      includeRevokedSiblings: true,
    });
    if (group.some((row) => row.disconnectScheduledAt)) {
      throw new Error("DISCONNECT_PENDING");
    }
  }

  const updated = await updateConnection(userId, connectionId, {
    accountId: captainAccountId,
    remoteKind,
    lastError: captainAccountId ? null : undefined,
    ...(captainAccountId && connection.status === "revoked"
      ? { status: "linked" }
      : {}),
  });

  if (captainAccountId) {
    await backfillCaptainAccountFromAisConnection(
      userId,
      captainAccountId,
      updated,
    );
  } else if (previousAccountId) {
    const leftover = bankAisAccountHasLiveRemote(
      await listBankAisConnections(actorUserId, personFilter),
      previousAccountId,
    );
    if (!leftover) {
      await setCaptainAccountAisStatus(userId, previousAccountId);
    }
  }

  return updated;
}

export type BankAisMapApplyItem = {
  connectionId: string;
  action: "link" | "create" | "skip";
  accountId?: string | null;
};

/**
 * Apply post-consent mapping: link to existing cash, create a new row, or skip.
 * Does not revoke the vendor connection on skip (that would drop the whole bank).
 */
export async function applyBankAisAccountMap(
  actorUserId: string,
  originConnectionId: string,
  items: readonly BankAisMapApplyItem[],
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BankAisConnectionRow[]> {
  await assertBankOpenBanking(actorUserId);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const origin = await loadScopedBankAisConnection(scope, originConnectionId);
  if (!origin) throw new Error("CONNECTION_NOT_FOUND");
  assertCanWriteLedgerRow(scope, origin.userId);
  const userId = origin.userId;

  const siblings = (
    await listBankAisConnections(actorUserId, personFilter)
  ).filter((row) => bankAisIsSameVendorGroup(origin, row));
  const allowed = new Set(siblings.map((row) => row.id));
  const mappedCash = new Set<string>();
  const keepIds = new Set(
    items
      .filter((item) => item.action !== "skip")
      .map((item) => item.connectionId),
  );

  // Before anything is saved, so a refusal leaves no half-applied assignment.
  await assertTypedLinkCurrencies(
    userId,
    items.flatMap((item) => {
      const accountId = item.accountId?.trim();
      const row = siblings.find((sibling) => sibling.id === item.connectionId);
      return item.action === "link" &&
        accountId &&
        row &&
        row.accountId !== accountId
        ? [{ row, accountId }]
        : [];
    }),
  );

  const out: BankAisConnectionRow[] = [];
  for (const item of items) {
    if (!allowed.has(item.connectionId)) {
      throw new Error("CONNECTION_NOT_FOUND");
    }
    const current = siblings.find((row) => row.id === item.connectionId);
    if (!current) throw new Error("CONNECTION_NOT_FOUND");

    if (item.action === "skip") {
      const remoteKind = refineAggregationAccountKind(
        current.remoteKind,
        current.remoteDisplayName,
      );
      out.push(
        await updateConnection(userId, item.connectionId, {
          accountId: null,
          lastError: BANK_AIS_MAP_SKIPPED,
          remoteKind,
        }),
      );
      continue;
    }

    let captainAccountId = item.accountId?.trim() || null;
    if (
      item.action === "link" &&
      captainAccountId &&
      current.accountId === captainAccountId &&
      current.status !== "revoked"
    ) {
      const remoteKind = refineAggregationAccountKind(
        current.remoteKind,
        current.remoteDisplayName,
      );
      if (remoteKind !== current.remoteKind) {
        out.push(
          await updateConnection(userId, item.connectionId, { remoteKind }),
        );
      } else {
        out.push(current);
      }
      if (captainAccountId) mappedCash.add(captainAccountId);
      continue;
    }
    if (item.action === "create") {
      let iban: string | null = null;
      let currency = "EUR";
      let ibanMasked = current.ibanMasked;
      let displayName = current.remoteDisplayName;
      let remoteKind = current.remoteKind;
      let holderName: string | null = null;
      let remoteProductCode = current.remoteProductCode ?? null;
      if (current.providerAccountId) {
        try {
          const adapter = requireAccountAggregationAdapter(current.provider);
          const details = await adapter.fetchAccountDetails(
            current.providerAccountId,
            { userId },
          );
          iban = details?.ibanFull?.replace(/\s+/g, "").toUpperCase() || null;
          ibanMasked = details?.ibanMasked ?? ibanMasked;
          displayName = details?.displayName ?? displayName;
          holderName = details?.accountHolderName ?? null;
          if (details?.kind) remoteKind = details.kind;
          if (details?.currency) {
            currency = details.currency.toUpperCase().slice(0, 3);
          }
          remoteProductCode =
            normalizeBanksapiProductCode(details?.productCode) ??
            remoteProductCode;
        } catch {
          // create still proceeds with masked identity
        }
      }
      remoteKind = refineAggregationAccountKind(remoteKind, displayName);
      const ownerLabel =
        usableAisOwnerLabel(holderName) ?? current.remoteHolderName;
      await updateConnection(userId, item.connectionId, {
        ibanMasked,
        remoteKind,
        ...(remoteProductCode ? { remoteProductCode } : {}),
        remoteDisplayName: displayName,
        remoteHolderName: ownerLabel,
      });
      const assigned = siblings
        .map((row) => out.find((item) => item.id === row.id) ?? row)
        .filter((row) => row.accountId?.trim());
      captainAccountId = await ensureCaptainCashAccountForAis(userId, {
        institutionName: current.institutionName,
        institutionId: current.institutionId,
        displayName,
        ownerLabel,
        kind: remoteKind,
        iban,
        ibanMasked,
        currency,
        index: out.length,
        takenIds: bankAisHostsReservedForOtherRemotes(assigned, {
          iban,
          ibanMasked,
          kind: remoteKind,
          holderName: ownerLabel,
        }),
      });
    } else if (!captainAccountId) {
      throw new Error("CAPTAIN_ACCOUNT_NOT_FOUND");
    }

    if (captainAccountId) mappedCash.add(captainAccountId);

    const linked = await linkBankAisToCaptainAccount(
      actorUserId,
      item.connectionId,
      captainAccountId,
      personFilter,
    );
    if (captainAccountId) {
      await revokeSiblingAisConnections(
        userId,
        captainAccountId,
        linked.id,
        keepIds,
      );
    }
    out.push(linked);
  }

  const previousHosts = new Set(
    siblings
      .map((row) => row.accountId?.trim())
      .filter((id): id is string => Boolean(id)),
  );
  const live = await listBankAisConnections(actorUserId, personFilter);
  for (const accountId of previousHosts) {
    if (bankAisAccountHasLiveRemote(live, accountId)) continue;
    await setCaptainAccountAisStatus(userId, accountId).catch(() => {});
  }
  return out;
}

export async function mergeBankAisDuplicateCash(
  actorUserId: string,
  keepAccountId: string,
  dropAccountId: string | readonly string[],
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{
  keepAccountId: string;
  droppedAccountId: string;
  droppedAccountIds: string[];
  remainingAccountIds: string[];
  dropped: boolean;
}> {
  await assertBankOpenBanking(actorUserId);
  const dropIds = normalizeAisMergeDropIds({
    keepAccountId,
    dropAccountIds:
      typeof dropAccountId === "string" ? [dropAccountId] : dropAccountId,
  });
  if (dropIds.length === 0) {
    throw new Error("AIS_MERGE_SAME_ACCOUNT");
  }
  const dropId = dropIds[0];
  if (!dropId || dropIds.length !== 1) {
    throw new Error("ACCOUNT_MERGE_MANY");
  }
  await applyAccountMerge({
    actorUserId,
    keepAccountId,
    dropAccountId: dropId,
    personFilter,
    resolutions: {},
  });
  return {
    keepAccountId,
    droppedAccountId: dropId,
    droppedAccountIds: [dropId],
    remainingAccountIds: [],
    dropped: false,
  };
}

export type BankAisAccountRevokeResult = {
  leftoverLive: number;
  scheduled: boolean;
  originId: string | null;
};

export async function revokeBankAisConnectionsForAccount(
  actorUserId: string,
  accountId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BankAisAccountRevokeResult> {
  const empty = { leftoverLive: 0, scheduled: false, originId: null };
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return empty;
  const ids = await withHouseholdLedgerDb(scope, async (db) => {
    const rows = await db
      .select({ id: bankAisConnections.id })
      .from(bankAisConnections)
      .where(
        and(
          ledgerUserIdPredicate(bankAisConnections.userId, scope.filterUserIds),
          eq(bankAisConnections.accountId, accountId),
          ne(bankAisConnections.status, "revoked"),
        ),
      );
    return rows.map((row) => row.id);
  });
  const originId = ids[0] ?? null;
  for (const id of ids) {
    await revokeBankAisConnection(actorUserId, id, personFilter).catch(
      () => {},
    );
  }
  const listed = await listBankAisConnections(actorUserId, personFilter);
  const origin =
    listed.find((row) => row.id === originId) ??
    listed.find((row) => row.accountId === accountId) ??
    null;
  if (!origin) {
    return {
      leftoverLive: 0,
      scheduled: false,
      originId,
    };
  }
  const group = bankAisVendorGroupRowsForDisconnect(origin, listed, {
    includeRevokedSiblings: true,
  });
  return {
    leftoverLive: group.filter((row) => row.status !== "revoked").length,
    scheduled: group.some((row) => row.disconnectScheduledAt),
    originId: origin.id,
  };
}

async function clearBankAisDisconnectSchedule(
  userId: string,
  ids: readonly string[],
): Promise<void> {
  if (ids.length === 0) return;
  await withServiceDbTransaction(async (db) => {
    await db
      .update(bankAisConnections)
      .set({
        disconnectScheduledAt: null,
        disconnectRestoreStatus: null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(bankAisConnections.userId, userId),
          inArray(bankAisConnections.id, [...ids]),
        ),
      );
  });
}

export async function revokeBankAisConnection(
  actorUserId: string,
  connectionId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<void> {
  await assertBankOpenBanking(actorUserId);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);

  const existing = await loadScopedBankAisConnection(scope, connectionId);
  if (!existing) return;
  assertCanWriteLedgerRow(scope, existing.userId);
  const userId = existing.userId;

  const leftover = (
    await listBankAisConnections(actorUserId, personFilter)
  ).filter(
    (row) =>
      row.id !== existing.id &&
      row.status !== "revoked" &&
      bankAisIsSameVendorGroup(existing, row),
  );
  if (leftover.length === 0) {
    await revokeBankAisVendorGroup(actorUserId, connectionId, personFilter);
    return;
  }

  await markBankAisConnectionsRevoked(userId, [existing.id]);

  if (
    existing.accountId &&
    !bankAisAccountHasLiveRemote(
      await listBankAisConnections(actorUserId, personFilter),
      existing.accountId,
    )
  ) {
    await setCaptainAccountAisStatus(userId, existing.accountId);
  }
}

function bankAisDisconnectHostIds(
  remotes: readonly BankAisConnectionRow[],
): string[] {
  return [
    ...new Set(
      remotes
        .map((row) => row.accountId?.trim())
        .filter((id): id is string => Boolean(id)),
    ),
  ];
}

/** Integrationen — stop Holen and delete the vendor login in this request. */
export async function revokeBankAisVendorGroup(
  actorUserId: string,
  connectionId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{ vendorRevoked: boolean }> {
  await assertBankOpenBanking(actorUserId);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);

  const existing = await loadScopedBankAisConnection(scope, connectionId);
  if (!existing) throw new Error("CONNECTION_NOT_FOUND");
  assertCanWriteLedgerRow(scope, existing.userId);
  const userId = existing.userId;

  const listed = await listBankAisConnections(actorUserId, personFilter);
  const revokeGroup = bankAisVendorGroupRowsForDisconnect(existing, listed, {
    includeRevokedSiblings: true,
  });
  const hostIds = bankAisDisconnectHostIds(revokeGroup);
  const alreadyGone =
    revokeGroup.every((row) => row.status === "revoked") &&
    revokeGroup.every((row) => !row.disconnectScheduledAt);
  if (alreadyGone) return { vendorRevoked: true };

  const ids = revokeGroup.map((row) => row.id);
  await markBankAisConnectionsRevoked(userId, ids, {
    disconnectScheduledAt: new Date(),
  });

  const live = await listBankAisConnections(actorUserId, personFilter);
  for (const accountId of hostIds) {
    if (bankAisAccountHasLiveRemote(live, accountId)) continue;
    await setCaptainAccountAisStatus(userId, accountId);
  }

  let vendorRevoked = false;
  try {
    const adapter = requireAccountAggregationAdapter(existing.provider);
    await adapter.revoke(bankAisVendorRef(existing), { userId });
    vendorRevoked = true;
  } catch (err) {
    if (bankAisVendorRevokeIsGone(err)) {
      vendorRevoked = true;
    } else {
      logger.warn("bank_ais.vendor_revoke_immediate_failed", {
        userId: userId.slice(0, 8),
        message: err instanceof Error ? err.message.slice(0, 180) : "error",
      });
    }
  }

  if (vendorRevoked) {
    await clearBankAisDisconnectSchedule(userId, ids);
  }

  const event = vendorRevoked ? "vendor_revoked" : "scheduled";
  try {
    await withUserDb(userId, async (db) => {
      await db.insert(auditLog).values({
        userId,
        action: "bank.ais_disconnect",
        entityType: "bank_ais_connection",
        entityId: existing.id,
        metadata: {
          event,
          provider: existing.provider,
          remoteCount: revokeGroup.length,
          accountCount: hostIds.length,
        },
      });
    });
  } catch {
    logger.warn("bank_ais.disconnect_audit_failed", { event });
  }

  return { vendorRevoked };
}

/** Leftover Zuweisen rows — Grok may only suggest a link. Empty when local draft is settled. */
export async function suggestBankAisAccountMap(
  actorUserId: string,
  originConnectionId: string,
  locale: "en" | "de" = "de",
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<AisMapGrokSuggestion[]> {
  await assertBankOpenBanking(actorUserId);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const originRow = await loadScopedBankAisConnection(
    scope,
    originConnectionId,
  );
  if (!originRow) throw new Error("CONNECTION_NOT_FOUND");
  const userId = originRow.userId;
  const connections = await listBankAisConnections(actorUserId, personFilter);
  const origin = connections.find((row) => row.id === originConnectionId);
  if (!origin || origin.status === "revoked") {
    throw new Error("CONNECTION_NOT_FOUND");
  }
  const live = connections.filter(
    (row) => row.status !== "revoked" && bankAisIsSameVendorGroup(origin, row),
  );
  const revoked = connections.filter(
    (row) =>
      row.status === "revoked" && row.institutionId === origin.institutionId,
  );
  const { getAccountsSettings } = await import("@/lib/captain/accounts");
  const cash = (
    await getAccountsSettings(actorUserId, { kind: "person", userId })
  ).filter((account) => accountCanAppearInBankAisMap(account.accountType));
  const identity = await getCaptainDisplayIdentity(actorUserId);
  const actorName = usableAisOwnerLabel(identity?.displayName);
  const draft = buildBankAisMapDraftWithCash(live, cash, {
    revoked,
    actorHolders: actorName ? [actorName] : [],
    actorUserId: userId,
  });
  const remotes = buildAisMapSuggestRemotes(live, draft);
  if (remotes.length === 0) return [];
  const taken = new Set(
    Object.values(draft)
      .filter((item) => item.action === "link" && item.accountId?.trim())
      .map((item) => item.accountId as string),
  );
  const candidates = buildAisMapSuggestCandidates(cash, taken);
  const { aiPersonFilterIncludesOtherPeople } = await import(
    "@/lib/captain/ai/ai-key-scope"
  );
  const raw = await suggestAisMapLinksWithGrok(
    actorUserId,
    remotes,
    candidates,
    locale,
    {
      includesOtherMembers: await aiPersonFilterIncludesOtherPeople(
        actorUserId,
        { kind: "person", userId },
      ),
      personFilter: { kind: "person", userId },
    },
  );
  if (!raw || raw.length === 0) return [];
  const { appliedIds, draft: next } = applyAisMapGrokSuggestions(
    draft,
    raw,
    cash,
    live,
  );
  return appliedIds.flatMap((id) => {
    const item = next[id];
    const accountId = item?.accountId?.trim();
    if (!accountId) return [];
    return [
      {
        connectionId: id,
        action: "link" as const,
        accountId,
        confidence: "high" as const,
      },
    ];
  });
}

/**
 * Cron: sync all linked connections that are due (owner-safe enumeration
 * then per-tenant sync). Uses owner listing only for IDs — each sync runs
 * as the connection owner (writeUserId), never remapped onto the household owner.
 */

export { mapBankAisError } from "@/lib/captain/bank-ais/bank-ais-error-map-shared";
