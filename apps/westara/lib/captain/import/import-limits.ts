/** Max workbook upload size — seed file is ~2 MB; cap abuse at 15 MB. */
export const MAX_IMPORT_BYTES = 15 * 1024 * 1024;

export const MAX_IMPORT_LABEL = "15 MB";

export function isImportFileTooLarge(bytes: number): boolean {
  return bytes > MAX_IMPORT_BYTES;
}
