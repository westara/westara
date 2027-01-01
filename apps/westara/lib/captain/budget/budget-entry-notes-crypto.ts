import "server-only";

/**
 * Seal and reveal `budget_entries.notes` with the household book envelope.
 * Plan rows are keyed by user, so the key is the user's book household
 * (same mapping as contracts and receipt lines). Leftover plaintext reads
 * as-is; it is sealed on the next write. System marker notes stay plaintext.
 */

import { isBudgetEntrySystemNote } from "@/lib/captain/budget/budget-entry-notes-shared";
import {
  encryptHouseholdBookFieldWithDek,
  getBookHouseholdIdForUser,
  getHouseholdBookDek,
  isBookFieldCiphertext,
  loadHouseholdBookDekMap,
  loadUserBookHouseholdIdMap,
  revealBookField,
} from "@/lib/captain/crypto/household-envelope";

export type BudgetEntryNotesSealer = (
  notes: string | null | undefined,
) => string | null;

function passThrough(notes: string | null | undefined): string | null {
  return notes ?? null;
}

/** True when the stored note needs no seal: empty, a marker, or sealed. */
function keepAsIs(notes: string | null | undefined): boolean {
  return (
    notes == null ||
    !notes.trim() ||
    isBudgetEntrySystemNote(notes) ||
    isBookFieldCiphertext(notes)
  );
}

/**
 * Load the user's household key once and return a synchronous sealer, for
 * loops that write many plan rows. No household or no key: plaintext stays.
 */
export async function loadBudgetEntryNotesSealer(
  userId: string,
): Promise<BudgetEntryNotesSealer> {
  const householdId = await getBookHouseholdIdForUser(userId);
  if (!householdId) return passThrough;
  const dek = await getHouseholdBookDek(householdId);
  return (notes) => {
    if (keepAsIs(notes)) return passThrough(notes);
    return encryptHouseholdBookFieldWithDek(householdId, dek, notes) ?? null;
  };
}

/** Seal one plan note for `userId`. Markers, empty, and null pass through. */
export async function sealBudgetEntryNotes(
  userId: string,
  notes: string | null | undefined,
): Promise<string | null> {
  if (keepAsIs(notes)) return passThrough(notes);
  const seal = await loadBudgetEntryNotesSealer(userId);
  return seal(notes);
}

/**
 * Decrypt `notes` on plan rows. Rows without ciphertext skip every lookup.
 * `fallbackUserId` covers selects that leave out `userId`. A note that will
 * not decrypt comes back null (same fail-soft as booking notes).
 */
export async function revealBudgetEntryNotes<
  T extends { notes: string | null; userId?: string | null },
>(rows: T[], fallbackUserId?: string): Promise<T[]> {
  const sealed = rows.filter((row) => isBookFieldCiphertext(row.notes));
  if (sealed.length === 0) return rows;
  const ownerOf = (row: T): string => row.userId ?? fallbackUserId ?? "";
  const householdByUser = await loadUserBookHouseholdIdMap(sealed.map(ownerOf));
  const deks = await loadHouseholdBookDekMap([...householdByUser.values()]);
  return rows.map((row) => {
    if (!isBookFieldCiphertext(row.notes)) return row;
    const householdId = householdByUser.get(ownerOf(row)) ?? "";
    const dek = householdId ? (deks.get(householdId) ?? null) : null;
    return {
      ...row,
      notes: householdId ? revealBookField(row.notes, dek, householdId) : null,
    };
  });
}
