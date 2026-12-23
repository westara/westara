/** Client-safe quick import triggers — equity file picker or household bank sheet. */

export const CAPTAIN_OPEN_QUICK_IMPORT_EVENT = "captain:open-quick-import";

/** Help & Learn article for the broker-file side panel. */
export const QUICK_IMPORT_HELP_HREF = "/help?item=data-broker-import";
export const CAPTAIN_OPEN_BANK_IMPORT_EVENT = "captain:open-bank-import";

/** Actuals (and any open budget surface) reloads its client booking list. */
export const CAPTAIN_BANK_IMPORT_SAVED_EVENT = "captain:bank-import-saved";

/** `sheet` opens the side panel. Omit it to open the file picker. */
export type CaptainOpenQuickImportDetail = {
  surface?: "sheet";
};

/** Optional files from Import page dropzone → bank sheet. Always a snapshot. */
export type CaptainOpenBankImportDetail = {
  files?: File[];
};

/**
 * Copy a live `FileList` before the input is reset or the drop event ends.
 * Call this in the change/drop handler, before any await.
 * A `FileList` empties when `input.value` is cleared, so a later read is empty.
 */
export function snapshotImportFiles(
  list: FileList | readonly File[] | null | undefined,
): File[] {
  if (!list || list.length === 0) return [];
  return Array.from(list);
}

/** @deprecated Use `import.quickImport.fabLabel` via useImportCopy(). */
export const QUICK_IMPORT_FAB_LABEL_KEY = "quickImport.fabLabel";

/** @deprecated Use `import.quickImport.shortcut` via useImportCopy(). */
export const QUICK_IMPORT_SHORTCUT_KEY = "quickImport.shortcut";

export function quickImportSurfaceFromEvent(event: Event): "sheet" | "picker" {
  if (!(event instanceof CustomEvent)) return "picker";
  const detail = event.detail as CaptainOpenQuickImportDetail | undefined;
  return detail?.surface === "sheet" ? "sheet" : "picker";
}

export function openQuickImportFilePicker(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(CAPTAIN_OPEN_QUICK_IMPORT_EVENT));
}

/** Open the broker-import side panel. The file is chosen inside the panel. */
export function openQuickImportSheet(): void {
  if (typeof window === "undefined") return;
  const detail: CaptainOpenQuickImportDetail = { surface: "sheet" };
  window.dispatchEvent(
    new CustomEvent(CAPTAIN_OPEN_QUICK_IMPORT_EVENT, { detail }),
  );
}

/**
 * Open the household bank statement sheet.
 * Pass `files` when the user already chose a file (e.g. Import page dropzone).
 */
export function openBankStatementImport(
  files?: File[] | FileList | null,
): void {
  if (typeof window === "undefined") return;
  const detail: CaptainOpenBankImportDetail = {};
  const snapshot = snapshotImportFiles(files);
  if (snapshot.length > 0) {
    detail.files = snapshot;
  }
  const event = new CustomEvent(CAPTAIN_OPEN_BANK_IMPORT_EVENT, { detail });
  waitingBankImport = event;
  window.dispatchEvent(event);
}

/**
 * The request to open the sheet that nobody has taken yet. A page with
 * `?import=1` asks while it mounts, before the host at the end of the shell
 * listens. The host picks it up when it starts.
 */
let waitingBankImport: Event | null = null;

/** Host only: open the sheet on every request, the one already waiting too. */
export function listenForBankStatementImport(
  onOpen: (files: File[] | null) => void,
): () => void {
  const handle = (event: Event) => {
    waitingBankImport = null;
    onOpen(filesFromBankImportEvent(event));
  };
  window.addEventListener(CAPTAIN_OPEN_BANK_IMPORT_EVENT, handle);
  if (waitingBankImport) handle(waitingBankImport);
  return () => {
    window.removeEventListener(CAPTAIN_OPEN_BANK_IMPORT_EVENT, handle);
  };
}

/** Tell the page under the sheet that new bookings were saved. */
export function notifyBankImportSaved(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(CAPTAIN_BANK_IMPORT_SAVED_EVENT));
}

export function filesFromBankImportEvent(event: Event): File[] | null {
  if (!(event instanceof CustomEvent)) return null;
  const detail = event.detail as CaptainOpenBankImportDetail | undefined;
  if (!detail?.files) return null;
  const list = [...detail.files];
  return list.length > 0 ? list : null;
}

export function isQuickImportShortcut(event: KeyboardEvent): boolean {
  return (
    (event.metaKey || event.ctrlKey) &&
    event.shiftKey &&
    event.key.toLowerCase() === "i"
  );
}
