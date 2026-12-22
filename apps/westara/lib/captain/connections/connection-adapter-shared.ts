/**
 * Provider adapter shapes. Factories take these deps so tests never load the DB.
 */

import type { BankAisReturnTo } from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import type { ConnectionProviderId } from "@/lib/captain/connections/connection-provider-registry-shared";
import type { ConnectionSnapshot } from "@/lib/captain/connections/connection-status-shared";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export type ConnectionAdapterFailureReason =
  | "coming"
  | "unavailable"
  | "invalid"
  | "failed";

export type ConnectionAdapterResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: ConnectionAdapterFailureReason; code?: string };

export type ConnectionActor = {
  actorUserId: string;
  personFilter: HouseholdPersonFilter;
};

export type ConnectionConnectRequest = ConnectionActor & {
  institutionId?: string | null;
  redirectUrl?: string | null;
  accountId?: string | null;
  apiKey?: string | null;
  userKey?: string | null;
  returnTo?: BankAisReturnTo | null;
  userLanguage?: string | null;
  customerIp?: string | null;
  userAgent?: string | null;
};

export type ConnectionCallbackRequest = {
  connectionId?: string | null;
  vendorSessionId?: string | null;
  vendorStatus?: string | null;
  signature?: string | null;
  sessionUserId?: string | null;
};

export type ConnectionSyncRequest = ConnectionActor & {
  connectionId?: string | null;
  accountId?: string | null;
  /** When set and different from the adapter, sync must not run. */
  ownerProvider?: string | null;
  customerIp?: string | null;
};

export type ConnectionDisconnectRequest = ConnectionActor & {
  connectionId?: string | null;
  accountId?: string | null;
  wipeImportedHistory?: boolean;
};

export type ConnectionStatusRequest = ConnectionActor;

export type ConnectionAdapter = {
  id: ConnectionProviderId;
  connect(
    input: ConnectionConnectRequest,
  ): Promise<ConnectionAdapterResult<unknown>>;
  callback(
    input: ConnectionCallbackRequest,
  ): Promise<ConnectionAdapterResult<unknown>>;
  sync(input: ConnectionSyncRequest): Promise<ConnectionAdapterResult<unknown>>;
  disconnect(
    input: ConnectionDisconnectRequest,
  ): Promise<ConnectionAdapterResult<unknown>>;
  status(
    input: ConnectionStatusRequest,
  ): Promise<ConnectionAdapterResult<ConnectionSnapshot>>;
};

export function connectionErrorCode(err: unknown): string {
  return err instanceof Error && err.message ? err.message : "FAILED";
}

export function connectionComingResult(): ConnectionAdapterResult<never> {
  return { ok: false, reason: "coming" };
}
