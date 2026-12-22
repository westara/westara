/**
 * CopyTrader child-depot names + leftover reuse.
 * Leftover is unmapped only — never the parent depot or a live sibling map.
 */

export const ETORO_COPY_VENDOR_ID = "copy:book";
export const ETORO_COPY_BOOK_NAME = "eToro · CopyTrader";
export const ETORO_COPY_BOOK_NAME_LEGACY = "eToro · Copy";

export function uniqueCopyBookName(takenNames: readonly string[]): string {
  const taken = new Set(takenNames.map((name) => name.trim()).filter(Boolean));
  if (!taken.has(ETORO_COPY_BOOK_NAME)) return ETORO_COPY_BOOK_NAME;
  let n = 2;
  let name = `${ETORO_COPY_BOOK_NAME} · ${n}`;
  while (taken.has(name)) {
    n += 1;
    name = `${ETORO_COPY_BOOK_NAME} · ${n}`;
  }
  return name;
}

export function isEtoroCopyBookName(name: string): boolean {
  const trimmed = name.trim();
  return (
    trimmed === ETORO_COPY_BOOK_NAME ||
    trimmed.startsWith(`${ETORO_COPY_BOOK_NAME} ·`) ||
    trimmed === ETORO_COPY_BOOK_NAME_LEGACY ||
    trimmed.startsWith(`${ETORO_COPY_BOOK_NAME_LEGACY} ·`)
  );
}

export type EtoroCopyBookCandidate = {
  id: string;
  name: string;
  institutionName: string | null;
};

export function pickLeftoverEtoroCopyBook(input: {
  depotAccountId: string;
  takenIds: ReadonlySet<string>;
  shells: readonly EtoroCopyBookCandidate[];
}): EtoroCopyBookCandidate | null {
  const hits = input.shells.filter((shell) => {
    if (shell.id === input.depotAccountId) return false;
    if (input.takenIds.has(shell.id)) return false;
    const inst = (shell.institutionName ?? "").trim().toLowerCase();
    const name = shell.name.trim();
    const looksEtoro = inst === "etoro" || name.startsWith("eToro ·");
    return looksEtoro && isEtoroCopyBookName(name);
  });
  if (hits.length === 0) return null;
  return hits[0] ?? null;
}
