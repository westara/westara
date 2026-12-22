import "server-only";

import {
  handleBankAisVendorCallback,
  loadBankAisPlatformStatus,
  revokeBankAisVendorGroup,
  startBankAisRequisition,
} from "@/lib/captain/bank-ais/bank-ais-service";
import { syncBankAisConnection } from "@/lib/captain/bank-ais/bank-ais-sync-service";
import { createComingConnectionAdapter } from "@/lib/captain/connections/coming-connection-adapter";
import type { ConnectionAdapter } from "@/lib/captain/connections/connection-adapter-shared";
import {
  buildConnectionCatalog,
  type ConnectionCatalogEntry,
  snapshotFromAisRows,
  snapshotFromBrokerRows,
} from "@/lib/captain/connections/connection-status-shared";
import { createEtoroConnectionAdapter } from "@/lib/captain/connections/etoro-connection-adapter";
import { createFinapiConnectionAdapter } from "@/lib/captain/connections/finapi-connection-adapter";
import { isEtoroConnectNewConnectsEnabled } from "@/lib/captain/etoro-connect/etoro-connect-enabled";
import {
  connectEtoro,
  disconnectEtoro,
  listEtoroConnectForActor,
} from "@/lib/captain/etoro-connect/etoro-connect-service";
import { syncEtoroConnection } from "@/lib/captain/etoro-connect/etoro-connect-sync";
import { isIbkrConnectNewConnectsEnabled } from "@/lib/captain/ibkr-connect/ibkr-connect-enabled";
import { listIbkrConnectForActor } from "@/lib/captain/ibkr-connect/ibkr-connect-service";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import { logger } from "@/lib/logger";
import { ensurePlatformRuntimeSettingsLoaded } from "@/lib/ops/platform-runtime-settings";

/**
 * Wire the existing services. HTTP routes stay the behavior surface.
 * These adapters are the same calls, for a later entry that must not
 * invent a second Web Form body or a second key check.
 */
export function createWiredConnectionAdapters(): {
  finapi: ConnectionAdapter;
  etoro: ConnectionAdapter;
  banksapi: ConnectionAdapter;
  ibkr: ConnectionAdapter;
  robinhood: ConnectionAdapter;
} {
  const finapi = createFinapiConnectionAdapter({
    startRequisition: (actorUserId, input, personFilter) =>
      startBankAisRequisition(actorUserId, input, personFilter),
    handleCallback: (input) => handleBankAisVendorCallback(input),
    syncConnection: (actorUserId, connectionId, personFilter, customerIp) =>
      syncBankAisConnection(
        actorUserId,
        connectionId,
        personFilter,
        customerIp,
      ),
    revokeGroup: (actorUserId, connectionId, personFilter) =>
      revokeBankAisVendorGroup(actorUserId, connectionId, personFilter),
    loadRows: async (actorUserId, personFilter) => {
      const status = await loadBankAisPlatformStatus(actorUserId, personFilter);
      return status.connections;
    },
  });

  const etoro = createEtoroConnectionAdapter({
    connectAccount: (actorUserId, input, personFilter) =>
      connectEtoro(actorUserId, input, personFilter),
    syncConnection: (actorUserId, connectionId) =>
      syncEtoroConnection(actorUserId, connectionId),
    disconnectAccount: (actorUserId, accountId, options, personFilter) =>
      disconnectEtoro(actorUserId, accountId, options, personFilter),
    listRows: (actorUserId, personFilter) =>
      listEtoroConnectForActor(actorUserId, personFilter),
  });

  const banksapi = createComingConnectionAdapter("banksapi", {
    loadSnapshot: async (input) => {
      const status = await loadBankAisPlatformStatus(
        input.actorUserId,
        input.personFilter,
      );
      return snapshotFromAisRows(status.connections, "banksapi").snapshot;
    },
  });
  const ibkr = createComingConnectionAdapter("ibkr", {
    loadSnapshot: async (input) => {
      const rows = await listIbkrConnectForActor(
        input.actorUserId,
        input.personFilter,
      );
      return snapshotFromBrokerRows(rows).snapshot;
    },
  });
  const robinhood = createComingConnectionAdapter("robinhood");

  return { finapi, etoro, banksapi, ibkr, robinhood };
}

export type ConnectionCatalogLoad = {
  providers: ConnectionCatalogEntry[];
  finapiAccessSandbox: boolean;
};

/**
 * One settings load, one AIS list, one eToro list, one IBKR list.
 * BANKSapi and IBKR cards can show a real row. Their adapters still
 * refuse a new session.
 */
export async function loadConnectionCatalog(
  actorUserId: string,
  personFilter: HouseholdPersonFilter,
): Promise<ConnectionCatalogLoad> {
  await ensurePlatformRuntimeSettingsLoaded();

  const [aisResult, etoroResult, ibkrResult] = await Promise.allSettled([
    loadBankAisPlatformStatus(actorUserId, personFilter),
    listEtoroConnectForActor(actorUserId, personFilter),
    listIbkrConnectForActor(actorUserId, personFilter),
  ]);

  if (aisResult.status === "rejected") {
    logger.warn("connections.catalog_ais_failed", {
      userId: actorUserId.slice(0, 8),
    });
  }
  if (etoroResult.status === "rejected") {
    logger.warn("connections.catalog_etoro_failed", {
      userId: actorUserId.slice(0, 8),
    });
  }
  if (ibkrResult.status === "rejected") {
    logger.warn("connections.catalog_ibkr_failed", {
      userId: actorUserId.slice(0, 8),
    });
  }

  const ais = aisResult.status === "fulfilled" ? aisResult.value : null;
  const etoroRows = etoroResult.status === "fulfilled" ? etoroResult.value : [];
  const ibkrRows = ibkrResult.status === "fulfilled" ? ibkrResult.value : [];
  const aisRows = ais?.connections ?? [];
  const finapiAccessSandbox = ais?.accessSandbox === true;

  if (
    ais == null &&
    etoroRows.length === 0 &&
    ibkrRows.length === 0 &&
    aisResult.status === "rejected"
  ) {
    throw aisResult.reason;
  }

  const providers = buildConnectionCatalog({
    finapi: {
      entitled: ais?.entitled === true,
      connectProviders: ais?.connectProviders ?? [],
      rows: aisRows,
    },
    banksapi: { rows: aisRows },
    etoro: {
      connectOffered: isEtoroConnectNewConnectsEnabled(),
      rows: etoroRows,
      listFailed: etoroResult.status === "rejected",
    },
    ibkr: {
      rows: ibkrRows,
      connectOffered: isIbkrConnectNewConnectsEnabled(),
      listFailed: ibkrResult.status === "rejected",
    },
  });

  return {
    providers,
    finapiAccessSandbox,
  };
}
