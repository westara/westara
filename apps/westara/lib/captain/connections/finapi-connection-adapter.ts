/**
 * finAPI adapter factory. Callers inject the existing bank AIS functions.
 * This file does not import those services.
 */

import type { BankAisReturnTo } from "@/lib/captain/bank-ais/bank-ais-ui-shared";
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
  type ConnectionAisStatusRow,
  snapshotFromAisRows,
} from "@/lib/captain/connections/connection-status-shared";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export type FinapiConnectionDeps = {
  startRequisition: (
    actorUserId: string,
    input: {
      institutionId: string;
      redirectUrl: string;
      provider: "finapi";
      accountId?: string | null;
      returnTo?: BankAisReturnTo;
      userLanguage?: string;
      customerIp?: string | null;
      userAgent?: string | null;
    },
    personFilter: HouseholdPersonFilter,
  ) => Promise<unknown>;
  handleCallback: (input: ConnectionCallbackRequest) => Promise<unknown>;
  syncConnection: (
    actorUserId: string,
    connectionId: string,
    personFilter: HouseholdPersonFilter,
    customerIp?: string | null,
  ) => Promise<unknown>;
  revokeGroup: (
    actorUserId: string,
    connectionId: string,
    personFilter: HouseholdPersonFilter,
  ) => Promise<unknown>;
  loadRows: (
    actorUserId: string,
    personFilter: HouseholdPersonFilter,
  ) => Promise<readonly ConnectionAisStatusRow[]>;
};

export function createFinapiConnectionAdapter(
  deps: FinapiConnectionDeps,
): ConnectionAdapter {
  return {
    id: "finapi",
    async connect(input: ConnectionConnectRequest) {
      const institutionId = input.institutionId?.trim() ?? "";
      if (!institutionId) {
        return {
          ok: false,
          reason: "invalid",
          code: "INSTITUTION_REQUIRED",
        };
      }
      const redirectUrl = input.redirectUrl?.trim() ?? "";
      if (!redirectUrl) {
        return { ok: false, reason: "invalid", code: "REDIRECT_REQUIRED" };
      }
      try {
        const value = await deps.startRequisition(
          input.actorUserId,
          {
            institutionId,
            redirectUrl,
            provider: "finapi",
            accountId: input.accountId ?? null,
            returnTo: input.returnTo ?? undefined,
            userLanguage: input.userLanguage ?? undefined,
            customerIp: input.customerIp ?? null,
            userAgent: input.userAgent ?? null,
          },
          input.personFilter,
        );
        return { ok: true, value };
      } catch (err) {
        return { ok: false, reason: "failed", code: connectionErrorCode(err) };
      }
    },
    async callback(input: ConnectionCallbackRequest) {
      try {
        const value = await deps.handleCallback(input);
        return { ok: true, value };
      } catch (err) {
        return { ok: false, reason: "failed", code: connectionErrorCode(err) };
      }
    },
    async sync(input: ConnectionSyncRequest) {
      if (input.ownerProvider && input.ownerProvider !== "finapi") {
        return { ok: false, reason: "invalid", code: "PROVIDER_MISMATCH" };
      }
      const connectionId = input.connectionId?.trim() ?? "";
      if (!connectionId) {
        return { ok: false, reason: "invalid", code: "CONNECTION_REQUIRED" };
      }
      try {
        const value = await deps.syncConnection(
          input.actorUserId,
          connectionId,
          input.personFilter,
          input.customerIp ?? null,
        );
        return { ok: true, value };
      } catch (err) {
        return { ok: false, reason: "failed", code: connectionErrorCode(err) };
      }
    },
    async disconnect(input: ConnectionDisconnectRequest) {
      const connectionId = input.connectionId?.trim() ?? "";
      if (!connectionId) {
        return { ok: false, reason: "invalid", code: "CONNECTION_REQUIRED" };
      }
      try {
        const value = await deps.revokeGroup(
          input.actorUserId,
          connectionId,
          input.personFilter,
        );
        return { ok: true, value };
      } catch (err) {
        return { ok: false, reason: "failed", code: connectionErrorCode(err) };
      }
    },
    async status(input: ConnectionStatusRequest) {
      try {
        const rows = await deps.loadRows(input.actorUserId, input.personFilter);
        return {
          ok: true,
          value: snapshotFromAisRows(rows, "finapi").snapshot,
        };
      } catch (err) {
        return {
          ok: false,
          reason: "failed",
          code: connectionErrorCode(err),
        };
      }
    },
  };
}
