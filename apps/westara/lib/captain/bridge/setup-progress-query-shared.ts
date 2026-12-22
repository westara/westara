/** React Query key for Bridge Einrichten / header setup-progress. */

import type { QueryClient } from "@tanstack/react-query";

export const BRIDGE_SETUP_PROGRESS_QUERY_KEY = [
  "bridge",
  "setup-progress",
] as const;

export const BRIDGE_SETUP_PROGRESS_SESSION_KEY =
  "captain.bridge.setup-progress.v1";

/**
 * Bumped on import-commit invalidate so a fetch that started before persist
 * cannot rewrite sessionStorage with stale `hasPortfolio: false`.
 */
let setupProgressWriteGeneration = 0;

export function bumpSetupProgressWriteGeneration(): number {
  setupProgressWriteGeneration += 1;
  return setupProgressWriteGeneration;
}

export function peekSetupProgressWriteGeneration(): number {
  return setupProgressWriteGeneration;
}

/** True when this fetch still owns session writes (not aborted / superseded). */
export function canCommitSetupProgressSession(
  startedAt: number,
  signal?: AbortSignal | null,
): boolean {
  return !signal?.aborted && startedAt === setupProgressWriteGeneration;
}

/** Clear session cache (after Ops force clear / Schließen / import commit). */
export function clearBridgeSetupProgressClientCache(): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(BRIDGE_SETUP_PROGRESS_SESSION_KEY);
  } catch {
    // ignore quota / private mode
  }
}

/**
 * A sent invite finishes Personen einladen before the next setup-progress
 * response. Pending invite counts as the step (`hasFamilyMember`).
 */
export function withFamilyInviteSent<
  T extends { snapshot: { hasFamilyMember: boolean } },
>(payload: T): T {
  if (payload.snapshot.hasFamilyMember) return payload;
  return {
    ...payload,
    snapshot: { ...payload.snapshot, hasFamilyMember: true },
  };
}

/**
 * Drop session + refetch setup-progress so `hasPortfolio` can flip after
 * a successful portfolio import (RQ staleTime is 30s otherwise).
 * Cancel in-flight fetches first so their queryFn cannot rewrite session.
 */
export function invalidateBridgeSetupProgress(
  queryClient: QueryClient,
): Promise<void> {
  bumpSetupProgressWriteGeneration();
  return (async () => {
    await queryClient.cancelQueries({
      queryKey: BRIDGE_SETUP_PROGRESS_QUERY_KEY,
    });
    clearBridgeSetupProgressClientCache();
    await queryClient.invalidateQueries({
      queryKey: BRIDGE_SETUP_PROGRESS_QUERY_KEY,
    });
  })();
}
