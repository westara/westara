/**
 * Pure Zuweisen leftover helpers — local draft first, Grok may only suggest a link.
 */

import { bankAisHoldersAllowAutoLink } from "@/lib/captain/bank-ais/bank-ais-account-identity-shared";
import {
  type BankAisRemoteKind,
  bankAisAccountCanHostRemoteKind,
  bankAisIbanLast4,
} from "@/lib/captain/bank-ais/bank-ais-shared";

type AisMapDraftSlice = {
  action: "link" | "create" | "skip";
  accountId: string | null;
};

export const AIS_MAP_GROK_MAX_REMOTES = 20;
export const AIS_MAP_GROK_MAX_CANDIDATES = 24;

export type AisMapGrokConfidence = "high" | "medium" | "low";

export type AisMapGrokSuggestion = {
  connectionId: string;
  action: "link";
  accountId: string;
  confidence: AisMapGrokConfidence;
};

export type AisMapSuggestRemote = {
  id: string;
  product: string | null;
  kind: BankAisRemoteKind | null;
  last4: string | null;
  holder: string | null;
};

export type AisMapSuggestCandidate = {
  id: string;
  name: string;
  type: string;
  last4: string | null;
  owner: string | null;
};

export function aisMapDraftNeedsGuess(
  item: AisMapDraftSlice | undefined,
): boolean {
  if (!item) return false;
  if (item.action === "skip") return false;
  if (item.action === "link" && item.accountId?.trim()) return false;
  return true;
}

export function buildAisMapSuggestRemotes(
  remotes: readonly {
    id: string;
    remoteDisplayName?: string | null;
    remoteKind?: BankAisRemoteKind | null;
    ibanMasked?: string | null;
    remoteHolderName?: string | null;
  }[],
  draft: Record<string, AisMapDraftSlice>,
): AisMapSuggestRemote[] {
  const out: AisMapSuggestRemote[] = [];
  for (const row of remotes) {
    if (!aisMapDraftNeedsGuess(draft[row.id])) continue;
    if (row.remoteKind === "membership" || row.remoteKind === "unknown") {
      continue;
    }
    out.push({
      id: row.id,
      product: row.remoteDisplayName?.trim() || null,
      kind: row.remoteKind ?? null,
      last4: bankAisIbanLast4(row.ibanMasked),
      holder: row.remoteHolderName?.trim() || null,
    });
    if (out.length >= AIS_MAP_GROK_MAX_REMOTES) break;
  }
  return out;
}

export function buildAisMapSuggestCandidates(
  cash: readonly {
    id: string;
    name?: string | null;
    accountType?: string | null;
    ibanLast4?: string | null;
    iban?: string | null;
    ownerLabel?: string | null;
  }[],
  takenIds?: ReadonlySet<string>,
): AisMapSuggestCandidate[] {
  const taken = takenIds ?? new Set<string>();
  return cash
    .filter((row) => !taken.has(row.id))
    .slice(0, AIS_MAP_GROK_MAX_CANDIDATES)
    .map((row) => ({
      id: row.id,
      name: row.name?.trim() || row.id,
      type: row.accountType?.trim() || "bank_cash",
      last4: row.ibanLast4?.trim() || bankAisIbanLast4(row.iban) || null,
      owner: row.ownerLabel?.trim() || null,
    }));
}

export function applyAisMapGrokSuggestions(
  draft: Record<string, AisMapDraftSlice>,
  suggestions: readonly AisMapGrokSuggestion[],
  cash: readonly {
    id: string;
    accountType?: string | null;
    ownerLabel?: string | null;
  }[],
  remotes: readonly {
    id: string;
    remoteKind?: BankAisRemoteKind | null;
    remoteHolderName?: string | null;
  }[],
  takenExtra?: ReadonlySet<string>,
  lockedIds?: ReadonlySet<string>,
): { draft: Record<string, AisMapDraftSlice>; appliedIds: string[] } {
  const next = { ...draft };
  const appliedIds: string[] = [];
  const taken = new Set(takenExtra);
  for (const item of Object.values(next)) {
    if (item.action === "link" && item.accountId?.trim()) {
      taken.add(item.accountId.trim());
    }
  }
  const remoteById = new Map(remotes.map((row) => [row.id, row] as const));
  for (const suggestion of suggestions) {
    if (suggestion.confidence !== "high") continue;
    if (lockedIds?.has(suggestion.connectionId)) continue;
    if (!aisMapDraftNeedsGuess(next[suggestion.connectionId])) continue;
    const accountId = suggestion.accountId.trim();
    if (!accountId || taken.has(accountId)) continue;
    const host = cash.find((row) => row.id === accountId);
    const remote = remoteById.get(suggestion.connectionId);
    if (
      !host ||
      !remote ||
      !bankAisAccountCanHostRemoteKind(
        host.accountType ?? "bank_cash",
        remote.remoteKind,
      ) ||
      !bankAisHoldersAllowAutoLink(remote.remoteHolderName, host.ownerLabel)
    ) {
      continue;
    }
    next[suggestion.connectionId] = { action: "link", accountId };
    taken.add(accountId);
    appliedIds.push(suggestion.connectionId);
  }
  return { draft: next, appliedIds };
}
