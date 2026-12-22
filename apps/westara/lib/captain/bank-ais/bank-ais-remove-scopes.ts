import "server-only";

import { requireAccountAggregationAdapter } from "@/lib/captain/account-aggregation/account-aggregation";
import type { AggregationConnectScope } from "@/lib/captain/account-aggregation/account-aggregation-shared";
import {
  assertBankOpenBanking,
  listBankAisConnections,
  loadScopedBankAisConnection,
  setCaptainAccountAisStatus,
  updateConnection,
} from "@/lib/captain/bank-ais/bank-ais-connection-store";
import {
  type BankAisRemoveScopesRefusal,
  bankAisAccountHasLiveRemote,
  bankAisIsSameVendorGroup,
  bankAisRemoveScopeRowRevoked,
  bankAisVendorRef,
  planBankAisRemoveScopes,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import { resolveHouseholdLedgerScope } from "@/lib/household/ledger-scope";
import {
  canWriteHouseholdLedgerRow,
  type HouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import { HouseholdWriteAccessError } from "@/lib/household/write-access";
import { logger } from "@/lib/logger";

export type BankAisRemoveScopesResult = {
  removed: string[];
  failed: string[];
  refused: BankAisRemoveScopesRefusal | null;
};

/**
 * Drop one or more account types from an existing bank login.
 * Does not delete the login and does not schedule a vendor disconnect.
 */
export async function removeBankAisScopes(
  actorUserId: string,
  connectionId: string,
  scopes: readonly AggregationConnectScope[],
  personFilter: HouseholdPersonFilter = { kind: "all" },
  trace: {
    customerIp?: string | null;
    userAgent?: string | null;
    requestId?: string | null;
  } = {},
): Promise<BankAisRemoveScopesResult> {
  await assertBankOpenBanking(actorUserId);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const origin = await loadScopedBankAisConnection(scope, connectionId);
  if (!origin || origin.status === "revoked") {
    throw new Error("CONNECTION_NOT_FOUND");
  }
  if (
    !canWriteHouseholdLedgerRow({
      actorUserId: scope.actorUserId,
      actorRole: scope.role,
      rowUserId: origin.userId,
      filter: scope.filter,
    })
  ) {
    throw new HouseholdWriteAccessError();
  }

  const empty: BankAisRemoveScopesResult = {
    removed: [],
    failed: [],
    refused: null,
  };
  const listed = await listBankAisConnections(actorUserId, personFilter);
  const live = listed.filter(
    (row) => row.status !== "revoked" && bankAisIsSameVendorGroup(origin, row),
  );
  const adapter = requireAccountAggregationAdapter(origin.provider);
  if (!adapter.deleteRemoteAccount) {
    empty.refused = "unsupported";
    return empty;
  }

  const vendorRef = bankAisVendorRef(origin);
  let ready = false;
  let categorizationPending = true;
  let vendorAccountIds: string[] = [];
  try {
    const view = await adapter.getStatus(vendorRef, {
      userId: origin.userId,
      customerIp: trace.customerIp,
    });
    ready = view.status === "active";
    categorizationPending = view.categorizationStatus === "pending";
    if (ready && !categorizationPending) {
      const accounts = await adapter.listAccounts(vendorRef, {
        userId: origin.userId,
        customerIp: trace.customerIp,
      });
      vendorAccountIds = accounts.map((account) => account.externalId);
    }
  } catch (err) {
    logger.warn("bank_ais.remove_scopes_status_failed", {
      requestId: trace.requestId?.slice(0, 36),
      vendorRef: vendorRef.slice(0, 12),
      message: err instanceof Error ? err.message.slice(0, 80) : "error",
    });
    empty.refused = "busy";
    return empty;
  }

  const plan = planBankAisRemoveScopes({
    ready,
    categorizationPending,
    live,
    vendorAccountIds,
    scopes,
  });
  if (plan.refusal) {
    logger.info("bank_ais.remove_scopes", {
      requestId: trace.requestId?.slice(0, 36),
      vendorRef: vendorRef.slice(0, 12),
      refused: plan.refusal,
      removed: 0,
      failed: 0,
    });
    return { removed: [], failed: [], refused: plan.refusal };
  }

  const removed: string[] = [];
  const failed: string[] = [];
  for (const target of plan.targets) {
    let outcome: "deleted" | "gone" | "busy" | "failed" | "unsupported" =
      "deleted";
    if (target.externalId) {
      outcome = await adapter.deleteRemoteAccount(target.externalId, {
        userId: origin.userId,
        customerIp: trace.customerIp,
        userAgent: trace.userAgent,
      });
    }
    if (outcome === "unsupported") {
      if (removed.length === 0) {
        return { removed: [], failed: [], refused: "unsupported" };
      }
      failed.push(target.connectionId);
      continue;
    }
    if (!bankAisRemoveScopeRowRevoked(outcome)) {
      failed.push(target.connectionId);
      continue;
    }
    await updateConnection(origin.userId, target.connectionId, {
      status: "revoked",
      lastError: null,
    });
    removed.push(target.connectionId);
  }

  const after = await listBankAisConnections(actorUserId, personFilter);
  const hosts = [
    ...new Set(
      live
        .map((row) => row.accountId?.trim())
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  for (const accountId of hosts) {
    if (!bankAisAccountHasLiveRemote(after, accountId)) {
      await setCaptainAccountAisStatus(origin.userId, accountId);
    }
  }

  logger.info("bank_ais.remove_scopes", {
    requestId: trace.requestId?.slice(0, 36),
    vendorRef: vendorRef.slice(0, 12),
    refused: null,
    removed: removed.length,
    failed: failed.length,
  });
  return { removed, failed, refused: null };
}
