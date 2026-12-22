/**
 * eToro adapter factory. Callers inject the existing read-key functions.
 * This file does not import those services. Connect does not sync.
 */

import type {
  ConnectionAdapter,
  ConnectionCallbackRequest,
  ConnectionConnectRequest,
  ConnectionDisconnectRequest,
  ConnectionStatusRequest,
  ConnectionSyncRequest,
} from "@/lib/captain/connections/connection-adapter-shared";
import { connectionErrorCode } from "@/lib/captain/connections/connection-adapter-shared";
import {
  type ConnectionBrokerStatusRow,
  snapshotFromBrokerRows,
} from "@/lib/captain/connections/connection-status-shared";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export type EtoroConnectionDeps = {
  connectAccount: (
    actorUserId: string,
    input: { accountId: string; apiKey: string; userKey: string },
    personFilter: HouseholdPersonFilter,
  ) => Promise<unknown>;
  syncConnection: (
    actorUserId: string,
    connectionId: string,
  ) => Promise<unknown>;
  disconnectAccount: (
    actorUserId: string,
    accountId: string,
    options: { wipeImportedHistory?: boolean } | undefined,
    personFilter: HouseholdPersonFilter,
  ) => Promise<unknown>;
  listRows: (
    actorUserId: string,
    personFilter: HouseholdPersonFilter,
  ) => Promise<readonly ConnectionBrokerStatusRow[]>;
};

export function createEtoroConnectionAdapter(
  deps: EtoroConnectionDeps,
): ConnectionAdapter {
  return {
    id: "etoro",
    async connect(input: ConnectionConnectRequest) {
      const accountId = input.accountId?.trim() ?? "";
      const apiKey = input.apiKey?.trim() ?? "";
      const userKey = input.userKey?.trim() ?? "";
      if (!accountId || !apiKey || !userKey) {
        return { ok: false, reason: "invalid", code: "KEY_REQUIRED" };
      }
      try {
        const value = await deps.connectAccount(
          input.actorUserId,
          { accountId, apiKey, userKey },
          input.personFilter,
        );
        return { ok: true, value };
      } catch (err) {
        const code = connectionErrorCode(err);
        if (code === "CONNECT_DISABLED") {
          return { ok: false, reason: "unavailable", code };
        }
        return { ok: false, reason: "failed", code };
      }
    },
    async callback(_input: ConnectionCallbackRequest) {
      return { ok: false, reason: "invalid", code: "NO_CALLBACK" };
    },
    async sync(input: ConnectionSyncRequest) {
      const connectionId = input.connectionId?.trim() ?? "";
      if (!connectionId) {
        return { ok: false, reason: "invalid", code: "CONNECTION_REQUIRED" };
      }
      try {
        const value = await deps.syncConnection(
          input.actorUserId,
          connectionId,
        );
        return { ok: true, value };
      } catch (err) {
        return { ok: false, reason: "failed", code: connectionErrorCode(err) };
      }
    },
    async disconnect(input: ConnectionDisconnectRequest) {
      const accountId = input.accountId?.trim() ?? "";
      if (!accountId) {
        return { ok: false, reason: "invalid", code: "ACCOUNT_REQUIRED" };
      }
      try {
        const value = await deps.disconnectAccount(
          input.actorUserId,
          accountId,
          { wipeImportedHistory: input.wipeImportedHistory === true },
          input.personFilter,
        );
        return { ok: true, value };
      } catch (err) {
        return { ok: false, reason: "failed", code: connectionErrorCode(err) };
      }
    },
    async status(input: ConnectionStatusRequest) {
      try {
        const rows = await deps.listRows(input.actorUserId, input.personFilter);
        return { ok: true, value: snapshotFromBrokerRows(rows).snapshot };
      } catch (err) {
        return { ok: false, reason: "failed", code: connectionErrorCode(err) };
      }
    },
  };
}
