/** Client-safe import file validation helpers. */

import type { ImportValidationErrorKey } from "@/lib/captain/import/import-copy-keys";
import {
  decodeImportedFileBuffer,
  decodeImportedText,
} from "@/lib/captain/import/import-text-encoding-shared";
import { isWestaraImportDocument } from "@/lib/captain/import/westara-import-document-shared";
import { looksLikeLogbookRestoreJson } from "@/lib/captain/reports/logbook-restore-shared";

export function isCsvFilename(name: string): boolean {
  return name.trim().toLowerCase().endsWith(".csv");
}

export function isJsonFilename(name: string): boolean {
  return name.trim().toLowerCase().endsWith(".json");
}

/** True when filename looks like OpenXML spreadsheet (.xlsx / .xlsm). */
export function isXlsxFilename(name: string): boolean {
  const lower = name.trim().toLowerCase();
  return lower.endsWith(".xlsx") || lower.endsWith(".xlsm");
}

/** True when buffer starts with ZIP magic (common for .xlsx). */
export function isXlsxBuffer(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 4) return false;
  const view = new Uint8Array(buffer, 0, 4);
  return (
    view[0] === 0x50 && view[1] === 0x4b && view[2] === 0x03 && view[3] === 0x04
  );
}

export function isOleXlsBuffer(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 4) return false;
  const view = new Uint8Array(buffer, 0, 4);
  return (
    view[0] === 0xd0 && view[1] === 0xcf && view[2] === 0x11 && view[3] === 0xe0
  );
}

export function isImportableFilename(name: string): boolean {
  const lower = name.trim().toLowerCase();
  return lower.endsWith(".csv") || lower.endsWith(".json");
}

export const IMPORT_ACCEPT_ALL_EXTENSIONS = ".csv,.json";

function decodeUtf8Sample(buffer: ArrayBuffer, maxBytes = 4096): string {
  return decodeImportedText(
    new Uint8Array(buffer.slice(0, Math.min(buffer.byteLength, maxBytes))),
  );
}

function decodeUtf8Full(buffer: ArrayBuffer): string {
  return decodeImportedFileBuffer(buffer);
}

/**
 * Accept only broker CSV, multi-sheet Westara import JSON, or logbook restore JSON.
 */
export function validateImportFile(
  name: string,
  buffer: ArrayBuffer,
): { ok: true } | { ok: false; errorKey: ImportValidationErrorKey } {
  const lower = name.trim().toLowerCase();

  if (lower.endsWith(".csv")) {
    // Spreadsheet binaries renamed to .csv should not enter the CSV parsers.
    if (isXlsxBuffer(buffer) || isOleXlsBuffer(buffer)) {
      return { ok: false, errorKey: "invalidXlsx" };
    }
    const text = decodeUtf8Sample(buffer);
    if (!text.trim()) {
      return { ok: false, errorKey: "csvEmpty" };
    }
    return { ok: true };
  }

  if (lower.endsWith(".json")) {
    if (buffer.byteLength === 0) {
      return { ok: false, errorKey: "jsonEmpty" };
    }
    if (isWestaraImportDocument(buffer)) {
      return { ok: true };
    }
    const text = decodeUtf8Full(buffer);
    if (looksLikeLogbookRestoreJson(text)) {
      return { ok: true };
    }
    return { ok: false, errorKey: "invalidJson" };
  }

  if (
    lower.endsWith(".xlsx") ||
    lower.endsWith(".xlsm") ||
    lower.endsWith(".xls") ||
    isXlsxBuffer(buffer) ||
    isOleXlsBuffer(buffer)
  ) {
    return { ok: false, errorKey: "invalidXlsx" };
  }

  return {
    ok: false,
    errorKey: "unsupportedFormats",
  };
}
