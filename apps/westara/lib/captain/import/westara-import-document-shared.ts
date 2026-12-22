/**
 * Multi-sheet Westara import document (JSON).
 * Intermediate format after broker CSV conversion and for import templates.
 */

import {
  type ImportSourceAccount,
  parseImportSourceAccount,
} from "@/lib/captain/import/import-source-account-shared";

/** Current schema id written by encoders. */
export const WESTARA_IMPORT_SCHEMA = "westara.import" as const;
/** Read-only legacy schema id — still accepted on decode. */
export const LEGACY_WESTARA_IMPORT_SCHEMA = "westara.captain.import" as const;

const ACCEPTED_IMPORT_SCHEMAS = new Set<string>([
  WESTARA_IMPORT_SCHEMA,
  LEGACY_WESTARA_IMPORT_SCHEMA,
]);

export type WestaraImportSheetRows = Record<string, unknown>[];

export type WestaraImportDocumentV1 = {
  schema: typeof WESTARA_IMPORT_SCHEMA | typeof LEGACY_WESTARA_IMPORT_SCHEMA;
  version: 1;
  sheets: Record<string, WestaraImportSheetRows>;
  /** Depot number and holder from a broker preamble. Omitted when unknown. */
  source?: ImportSourceAccount;
};

export function encodeWestaraImportDocument(
  sheets: Record<string, WestaraImportSheetRows>,
  source?: ImportSourceAccount,
): ArrayBuffer {
  const doc: WestaraImportDocumentV1 = {
    schema: WESTARA_IMPORT_SCHEMA,
    version: 1,
    sheets,
    ...(source ? { source } : {}),
  };
  const bytes = new TextEncoder().encode(`${JSON.stringify(doc)}\n`);
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  );
}

export function decodeWestaraImportDocument(
  buffer: ArrayBuffer,
): WestaraImportDocumentV1 | null {
  try {
    const text = new TextDecoder("utf-8", { fatal: false }).decode(
      new Uint8Array(buffer),
    );
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== "object") return null;
    const o = parsed as Record<string, unknown>;
    if (
      typeof o.schema !== "string" ||
      !ACCEPTED_IMPORT_SCHEMAS.has(o.schema) ||
      o.version !== 1
    ) {
      return null;
    }
    if (!o.sheets || typeof o.sheets !== "object" || Array.isArray(o.sheets)) {
      return null;
    }
    const sheets: Record<string, WestaraImportSheetRows> = {};
    for (const [name, rows] of Object.entries(
      o.sheets as Record<string, unknown>,
    )) {
      if (!Array.isArray(rows)) return null;
      sheets[name] = rows as WestaraImportSheetRows;
    }
    const source = parseImportSourceAccount(o.source);
    return {
      schema: o.schema as WestaraImportDocumentV1["schema"],
      version: 1,
      sheets,
      ...(source ? { source } : {}),
    };
  } catch {
    return null;
  }
}

export function isWestaraImportDocument(buffer: ArrayBuffer): boolean {
  return decodeWestaraImportDocument(buffer) != null;
}

export function westaraImportFileFromBuffer(
  buffer: ArrayBuffer,
  baseName: string,
  source?: File,
): File {
  const safeName = baseName.replace(/\.[^.]+$/, "") || "westara-import";
  return new File([buffer], `${safeName}-westara-import.json`, {
    type: "application/json",
    lastModified: source?.lastModified ?? Date.now(),
  });
}

/** Positive guidance when the upload is not a supported import format. */
export const IMPORT_FORMAT_HINT_MESSAGE =
  "Use a broker CSV or Westara logbook/import JSON.";
