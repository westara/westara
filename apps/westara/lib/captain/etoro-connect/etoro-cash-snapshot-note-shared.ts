/**
 * Logbook note for an eToro Giro `opening_balance`.
 * The booked quantity stays spendable plus positive frozen cash.
 * This note keeps that split, and the previous booked quantity, because the
 * row is overwritten in place.
 *
 * `available` is the booked Giro (spendable plus reserved). Do not add
 * `reserved` on top of it. Numbers are invariant dot-decimals.
 */

export const ETORO_CASH_SNAPSHOT_NOTE_PREFIX = "Cash balance snapshot · eToro";

/** SQL / scan marker. The formatter always places `available` next. */
export const ETORO_CASH_SNAPSHOT_NOTE_LIKE =
  "Cash balance snapshot · eToro · available %";

export type EtoroCashSnapshotNote = {
  /** Booked Giro. Same number as the opening_balance quantity. */
  available: number;
  /** Positive frozen cash included in `available`. Zero when none. */
  reserved: number;
  /** Previous booked quantity. Null on the first snapshot. */
  was: number | null;
  /** Previous reserved. Null when the previous note had no split. */
  wasReserved: number | null;
};

const TOKEN_RE =
  /(?:^| · )(available|reserved|wasReserved|was) (-?\d+(?:\.\d+)?)(?= · |$)/g;

/** Invariant amount for the note. At least two decimals, no grouping. */
export function formatEtoroCashNoteAmount(value: number): string {
  if (!Number.isFinite(value)) return "0.00";
  const negative = value < 0;
  const [whole, frac = ""] = Math.abs(value).toFixed(8).split(".");
  const trimmed = frac.replace(/0+$/, "");
  const decimals = trimmed.length < 2 ? trimmed.padEnd(2, "0") : trimmed;
  return `${negative ? "-" : ""}${whole}.${decimals}`;
}

export function formatEtoroCashSnapshotNote(input: {
  available: number;
  reserved: number;
  was?: number | null;
  wasReserved?: number | null;
}): string {
  const reserved =
    Number.isFinite(input.reserved) && input.reserved > 0 ? input.reserved : 0;
  const parts = [
    ETORO_CASH_SNAPSHOT_NOTE_PREFIX,
    `available ${formatEtoroCashNoteAmount(input.available)}`,
    `reserved ${formatEtoroCashNoteAmount(reserved)}`,
  ];
  if (input.was != null && Number.isFinite(input.was)) {
    parts.push(`was ${formatEtoroCashNoteAmount(input.was)}`);
    if (input.wasReserved != null && Number.isFinite(input.wasReserved)) {
      parts.push(`wasReserved ${formatEtoroCashNoteAmount(input.wasReserved)}`);
    }
  }
  return parts.join(" · ");
}

export function parseEtoroCashSnapshotNote(
  notes: string | null | undefined,
): EtoroCashSnapshotNote | null {
  if (!notes) return null;
  const text = notes.trim();
  if (!text.startsWith(ETORO_CASH_SNAPSHOT_NOTE_PREFIX)) return null;
  const found = new Map<string, number>();
  for (const match of text.matchAll(TOKEN_RE)) {
    const key = match[1];
    const value = Number(match[2]);
    if (!key || !Number.isFinite(value) || found.has(key)) continue;
    found.set(key, value);
  }
  const available = found.get("available");
  const reserved = found.get("reserved");
  if (available == null || reserved == null) return null;
  return {
    available,
    reserved,
    was: found.get("was") ?? null,
    wasReserved: found.get("wasReserved") ?? null,
  };
}

/**
 * Next snapshot note. `was` is the previous booked quantity.
 * `wasReserved` is written only when the previous note already had a split.
 */
export function etoroCashSnapshotNoteFromPrior(input: {
  booked: number;
  reserved: number;
  previousQuantity: number | null;
  previousNotes: string | null;
}): string {
  const prior =
    input.previousQuantity != null
      ? parseEtoroCashSnapshotNote(input.previousNotes)
      : null;
  return formatEtoroCashSnapshotNote({
    available: input.booked,
    reserved: input.reserved,
    was: input.previousQuantity,
    wasReserved: prior ? prior.reserved : null,
  });
}
