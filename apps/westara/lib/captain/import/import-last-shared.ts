/** Client-safe last-import reminder (localStorage). */

export type LastImportRecord = {
  at: string;
  fileName: string;
  rowCount?: number;
  broker?: string;
};

const STORAGE_KEY = "captain:last-import";

export function readLastImport(): LastImportRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LastImportRecord;
    if (!parsed?.at || !parsed?.fileName) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeLastImport(record: LastImportRecord): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Ignore quota / private mode errors.
  }
}

export function formatLastImportAge(at: string): string {
  const then = Date.parse(at);
  if (Number.isNaN(then)) return "recently";
  const days = Math.floor((Date.now() - then) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  if (days < 30) return `${Math.floor(days / 7)} weeks ago`;
  return `${Math.floor(days / 30)} months ago`;
}
