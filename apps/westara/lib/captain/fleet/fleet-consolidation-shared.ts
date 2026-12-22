/** Client-safe helpers for cross-account fleet consolidation hints. */

export type FleetConsolidationHint = {
  fromAccountIds: string[];
  fromAccountNames: string[];
};

const CONSOLIDATION_MARKER_RE =
  /<!--captain:consolidated:([a-zA-Z0-9-]+(?:,[a-zA-Z0-9-]+)*)-->/i;

const OPENING_BALANCE_HASH_RE = /^ob:([^:]+):(.+)$/i;

export function parseConsolidatedAccountIds(
  notes: string | null | undefined,
): string[] {
  if (!notes) return [];
  const match = notes.match(CONSOLIDATION_MARKER_RE);
  if (!match?.[1]) return [];
  return [
    ...new Set(
      match[1]
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean),
    ),
  ];
}

export function openingBalanceHashAccountId(
  importHash: string | null | undefined,
  symbol: string,
): string | null {
  const hash = importHash?.trim();
  if (!hash) return null;
  const match = hash.match(OPENING_BALANCE_HASH_RE);
  if (!match?.[1] || !match[2]) return null;
  if (match[2].trim().toUpperCase() !== symbol.trim().toUpperCase()) {
    return null;
  }
  return match[1].trim() || null;
}

export function stripConsolidationMarker(
  notes: string | null | undefined,
): string | null {
  if (!notes) return null;
  const stripped = notes.replace(CONSOLIDATION_MARKER_RE, "").trim();
  return stripped || null;
}

/** User-facing holding notes — strips internal consolidation markers. */
export function displayFleetHoldingNotes(
  notes: string | null | undefined,
): string | null {
  return stripConsolidationMarker(notes);
}

export function mergeConsolidationMarker(
  notes: string | null | undefined,
  accountIds: string[],
): string | null {
  const unique = [
    ...new Set(accountIds.map((id) => id.trim()).filter(Boolean)),
  ];
  const base = stripConsolidationMarker(notes);
  if (unique.length === 0) return base;
  const marker = `<!--captain:consolidated:${unique.join(",")}-->`;
  return base ? `${base}\n${marker}` : marker;
}

export function buildFleetConsolidationHint(input: {
  fromAccountIds: string[];
  accountNameById: Map<string, string>;
}): FleetConsolidationHint | null {
  const fromAccountIds = [
    ...new Set(input.fromAccountIds.map((id) => id.trim()).filter(Boolean)),
  ];
  if (fromAccountIds.length === 0) return null;

  const fromAccountNames = fromAccountIds.map(
    (id) => input.accountNameById.get(id)?.trim() || "Unknown depot",
  );

  return { fromAccountIds, fromAccountNames };
}

export function fleetConsolidationTooltip(
  hint: FleetConsolidationHint,
): string {
  const names = hint.fromAccountNames.filter(Boolean);
  if (names.length === 0) {
    return "Activity events from another depot were consolidated onto this account.";
  }
  if (names.length === 1) {
    return `Activity events from ${names[0]} were consolidated onto this depot.`;
  }
  return `Activity events from ${names.join(", ")} were consolidated onto this depot.`;
}

export function fleetConsolidationShortLabel(
  hint: FleetConsolidationHint,
): string | null {
  const count = hint.fromAccountNames.length;
  if (count <= 0) return null;
  return count === 1 ? "+1 depot" : `+${count} depots`;
}
