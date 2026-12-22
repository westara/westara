/**
 * COMING card adapter. Mutations never call the injected vendor hooks.
 */

import type {
  ConnectionAdapter,
  ConnectionCallbackRequest,
  ConnectionConnectRequest,
  ConnectionDisconnectRequest,
  ConnectionStatusRequest,
  ConnectionSyncRequest,
} from "@/lib/captain/connections/connection-adapter-shared";
import { connectionComingResult } from "@/lib/captain/connections/connection-adapter-shared";
import type { ConnectionProviderId } from "@/lib/captain/connections/connection-provider-registry-shared";
import {
  type ConnectionSnapshot,
  emptyConnectionSnapshot,
} from "@/lib/captain/connections/connection-status-shared";

export type ComingConnectionDeps = {
  /** Optional read of rows that already exist. Not a connect. */
  loadSnapshot?: (
    input: ConnectionStatusRequest,
  ) => Promise<ConnectionSnapshot>;
  onConnect?: () => Promise<unknown>;
  onCallback?: () => Promise<unknown>;
  onSync?: () => Promise<unknown>;
  onDisconnect?: () => Promise<unknown>;
};

export function createComingConnectionAdapter(
  id: Extract<ConnectionProviderId, "banksapi" | "ibkr" | "robinhood">,
  deps: ComingConnectionDeps = {},
): ConnectionAdapter {
  return {
    id,
    async connect(_input: ConnectionConnectRequest) {
      return connectionComingResult();
    },
    async callback(_input: ConnectionCallbackRequest) {
      return connectionComingResult();
    },
    async sync(_input: ConnectionSyncRequest) {
      return connectionComingResult();
    },
    async disconnect(_input: ConnectionDisconnectRequest) {
      return connectionComingResult();
    },
    async status(input: ConnectionStatusRequest) {
      if (!deps.loadSnapshot) {
        return { ok: true, value: emptyConnectionSnapshot() };
      }
      try {
        const value = await deps.loadSnapshot(input);
        return { ok: true, value };
      } catch {
        return { ok: false, reason: "failed", code: "STATUS_FAILED" };
      }
    },
  };
}
