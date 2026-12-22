/**
 * Balance signal for the import account suggestion. Pure, money-adjacent:
 * it only ever suggests, the picker still lets the user change it.
 */

export type BankImportBalanceCandidate = {
  id: string;
  /** Account balance in its native currency. Null/unknown never matches. */
  balance: number | null | undefined;
  currency: string | null | undefined;
};

export type BankImportFileBalances = {
  opening: number | null | undefined;
  closing: number | null | undefined;
  currency: string | null | undefined;
};

/** Equal to the cent. */
export const BANK_IMPORT_BALANCE_EXACT_TOLERANCE = 0.005;

function isMoney(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function sameCurrency(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  const left = a?.trim().toUpperCase() ?? "";
  const right = b?.trim().toUpperCase() ?? "";
  return left !== "" && left === right;
}

/**
 * Distance from an account to the file: the closer of opening and closing.
 * An account that already holds the previous import sits at the file's
 * opening; one that was updated by this very file sits at its closing.
 */
function distanceToFile(
  candidate: BankImportBalanceCandidate,
  file: BankImportFileBalances,
): number | null {
  if (!isMoney(candidate.balance)) return null;
  if (!sameCurrency(candidate.currency, file.currency)) return null;
  const distances = [file.opening, file.closing]
    .filter(isMoney)
    .map((value) => Math.abs((candidate.balance as number) - value));
  return distances.length > 0 ? Math.min(...distances) : null;
}

function rankByDistance(
  candidates: readonly BankImportBalanceCandidate[],
  file: BankImportFileBalances,
): { id: string; distance: number }[] {
  return candidates
    .map((candidate) => ({
      id: candidate.id,
      distance: distanceToFile(candidate, file),
    }))
    .filter(
      (entry): entry is { id: string; distance: number } =>
        entry.distance != null,
    )
    .sort((a, b) => a.distance - b.distance);
}

/**
 * Tiebreak inside a set that other signals could not split: the account that
 * is clearly closest. "Clearly" = it matches to the cent while the runner-up
 * does not, or it is at most half as far away as the runner-up.
 * One scored candidate is not a tiebreak: null.
 */
export function pickClosestBalanceAccountId(
  candidates: readonly BankImportBalanceCandidate[],
  file: BankImportFileBalances,
): string | null {
  const ranked = rankByDistance(candidates, file);
  const best = ranked[0];
  const second = ranked[1];
  if (!best || !second) return null;
  if (best.distance <= BANK_IMPORT_BALANCE_EXACT_TOLERANCE) {
    return second.distance > BANK_IMPORT_BALANCE_EXACT_TOLERANCE
      ? best.id
      : null;
  }
  return best.distance * 2 <= second.distance ? best.id : null;
}

/**
 * Last-resort suggestion for a file with no IBAN and no name hit: exactly one
 * account holds a non-zero balance equal to the file's opening or closing
 * balance to the cent. Zero is too common to mean anything.
 */
export function pickExactBalanceAccountId(
  candidates: readonly BankImportBalanceCandidate[],
  file: BankImportFileBalances,
): string | null {
  const nonZeroFile: BankImportFileBalances = {
    ...file,
    opening: isMoney(file.opening) && file.opening !== 0 ? file.opening : null,
    closing: isMoney(file.closing) && file.closing !== 0 ? file.closing : null,
  };
  const hits = rankByDistance(candidates, nonZeroFile).filter(
    (entry) => entry.distance <= BANK_IMPORT_BALANCE_EXACT_TOLERANCE,
  );
  return hits.length === 1 ? (hits[0]?.id ?? null) : null;
}
