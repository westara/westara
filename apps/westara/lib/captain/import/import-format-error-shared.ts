/**
 * Structured format errors from import prep / validation (client + server safe).
 */

import type { ImportValidationErrorKey } from "@/lib/captain/import/import-copy-keys";
import { IMPORT_FORMAT_HINT_MESSAGE } from "@/lib/captain/import/westara-import-document-shared";

export type ImportFormatErrorCode = ImportValidationErrorKey | "format";

export class ImportFormatError extends Error {
  readonly code: ImportFormatErrorCode;

  constructor(
    code: ImportFormatErrorCode = "unsupportedFormats",
    message: string = IMPORT_FORMAT_HINT_MESSAGE,
  ) {
    super(message);
    this.name = "ImportFormatError";
    this.code = code;
  }
}

export function isImportFormatError(err: unknown): err is ImportFormatError {
  return err instanceof ImportFormatError;
}

/** Map a thrown format error to a validation/UI error key. */
export function importFormatErrorKey(
  err: unknown,
): ImportValidationErrorKey | null {
  if (err instanceof ImportFormatError) {
    if (err.code === "format") return "unsupportedFormats";
    return err.code;
  }
  if (err instanceof Error && err.message === IMPORT_FORMAT_HINT_MESSAGE) {
    return "unsupportedFormats";
  }
  return null;
}
