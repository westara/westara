/** Convert broker CSV / Westara JSON exports into multi-sheet import documents. */

import type { ImportPrepNotice } from "@/lib/captain/import/import-copy-keys";
import { ImportFormatError } from "@/lib/captain/import/import-format-error-shared";
import { detectImportFileLane } from "@/lib/captain/import/import-lane-sniff-shared";
import { parseVolksbankSourceAccount } from "@/lib/captain/import/import-source-account-shared";
import { decodeImportedFileBuffer } from "@/lib/captain/import/import-text-encoding-shared";
import { detectBrokerPreset } from "@/lib/captain/import/parsers/broker-detect";
import type { BrokerPresetId } from "@/lib/captain/import/parsers/broker-presets-shared";
import {
  type BrokerTransactionRow,
  buildWestaraImportFromBrokerRows,
  westaraImportFileFromBuffer,
} from "@/lib/captain/import/parsers/broker-workbook-shared";
import {
  isComdirectCsv,
  parseComdirectCsv,
} from "@/lib/captain/import/parsers/comdirect-parser";
import {
  isEtoroCsv,
  parseEtoroCsvWithMeta,
  totalEtoroSkipped,
} from "@/lib/captain/import/parsers/etoro-parser";
import {
  type CsvColumnMapping,
  parseGenericCsv,
} from "@/lib/captain/import/parsers/generic-csv-mapper";
import {
  isIbkrCsv,
  parseIbkrCsvWithMeta,
} from "@/lib/captain/import/parsers/ibkr-parser";
import {
  isRobinhoodCsv,
  parseRobinhoodCsvWithMeta,
  ROBINHOOD_EU_QUANTITY_ERROR,
  ROBINHOOD_NO_ROWS_ERROR,
  totalRobinhoodSkipped,
} from "@/lib/captain/import/parsers/robinhood-parser";
import {
  isTradeRepublicCsv,
  parseTradeRepublicCsv,
} from "@/lib/captain/import/parsers/trade-republic-parser";
import {
  isDepotbestandFilename,
  isVolksbankCsv,
  isVolksbankDepotbestandCsv,
  parseVolksbankCsv,
} from "@/lib/captain/import/parsers/volksbank-parser";
import { isWestaraImportDocument } from "@/lib/captain/import/westara-import-document-shared";
import { formatLogbookExportType } from "@/lib/captain/reports/logbook-export-shared";
import {
  looksLikeLogbookRestoreJson,
  parseLogbookRestoreSource,
} from "@/lib/captain/reports/logbook-restore-shared";

export type BrokerImportPrepResult = {
  file: File;
  broker: BrokerPresetId;
  detected: boolean;
  converted: boolean;
  rowCount?: number;
  columnMapping?: CsvColumnMapping;
  /** Locale-neutral toast / inspect whisper — format via import copy. */
  notice?: ImportPrepNotice;
};

function isCsvFile(name: string): boolean {
  return name.trim().toLowerCase().endsWith(".csv");
}

function isJsonFile(name: string): boolean {
  return name.trim().toLowerCase().endsWith(".json");
}

function isExcelFile(name: string): boolean {
  const lower = name.trim().toLowerCase();
  return (
    lower.endsWith(".xlsx") || lower.endsWith(".xlsm") || lower.endsWith(".xls")
  );
}

function decodeText(buffer: ArrayBuffer): string {
  return decodeImportedFileBuffer(buffer);
}

function defaultAccountForBroker(broker: BrokerPresetId): string {
  switch (broker) {
    case "etoro":
      return "eToro";
    case "robinhood":
      return "Robinhood";
    case "volksbank":
      return "Volksbank Depot";
    case "comdirect":
      return "Comdirect Depot";
    case "consorsbank":
      return "Consorsbank Depot";
    case "trade_republic":
      return "Trade Republic";
    case "interactive_brokers":
      return "Interactive Brokers";
    case "degiro":
      return "DEGIRO";
    default:
      return "Imported Broker";
  }
}

function resolveBroker(
  preset: BrokerPresetId,
  filename: string,
  buffer: ArrayBuffer,
): { broker: BrokerPresetId; detected: boolean } {
  if (preset !== "auto") {
    return { broker: preset, detected: false };
  }
  return { broker: detectBrokerPreset(filename, buffer), detected: true };
}

function throwFormatError(
  code: ConstructorParameters<
    typeof ImportFormatError
  >[0] = "unsupportedFormats",
): never {
  // Message is English fallback; UI/API map `code` to locale validation strings.
  throw new ImportFormatError(code);
}

export async function prepareBrokerImportFile(
  source: File,
  preset: BrokerPresetId = "auto",
  options?: {
    columnMapping?: CsvColumnMapping;
    cashMode?: boolean;
  },
): Promise<BrokerImportPrepResult> {
  const buffer = await source.arrayBuffer();

  if (isExcelFile(source.name)) {
    throwFormatError("invalidXlsx");
  }

  // Already a multi-sheet import document (post-conversion or template).
  if (isWestaraImportDocument(buffer)) {
    return {
      file: source,
      broker: "auto",
      detected: true,
      converted: false,
      notice: { key: "westaraReady" },
    };
  }

  // Westara logbook JSON / full data export → multi-sheet import document.
  if (isJsonFile(source.name) || looksLikeJsonBuffer(buffer)) {
    const text = decodeText(buffer);
    if (looksLikeLogbookRestoreJson(text)) {
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(text) as unknown;
      } catch {
        throwFormatError("invalidJson");
      }
      const sourceDoc = parseLogbookRestoreSource(parsedJson);
      if (sourceDoc) {
        const transactions =
          sourceDoc.kind === "logbook_export"
            ? sourceDoc.document.transactions
            : sourceDoc.transactions;
        const rows: BrokerTransactionRow[] = transactions.map((tx) => ({
          Date: tx.transactionDate,
          Account: tx.accountName || "Imported",
          Symbol: tx.symbol,
          Name: tx.name ?? undefined,
          Type: formatLogbookExportType(tx.transactionType),
          Qty: tx.quantity,
          Price: tx.price,
          Amount: tx.amount,
          Fee: tx.fee,
          Tax: tx.tax,
          Currency: tx.currency,
          "FX Rate": tx.fxRate,
          Exchange: tx.exchange ?? undefined,
          Notes: tx.notes ?? undefined,
          "External Ref": tx.externalRef ?? undefined,
        }));
        const converted = buildWestaraImportFromBrokerRows(rows);
        const baseName =
          source.name.replace(/\.json$/i, "") || "westara-logbook";
        return {
          file: westaraImportFileFromBuffer(converted, baseName, source),
          broker: "auto",
          detected: true,
          converted: true,
          rowCount: rows.length,
          notice: {
            key: "westaraRestore",
            params: { count: rows.length },
          },
        };
      }
    }
    if (isJsonFile(source.name)) {
      throwFormatError("invalidJson");
    }
  }

  const { broker, detected } = resolveBroker(preset, source.name, buffer);

  // Only parse as CSV when the upload is actually a CSV file.
  if (isCsvFile(source.name)) {
    try {
      return prepareCsvImport(source, buffer, broker, detected, options);
    } catch (err) {
      if (err instanceof ImportFormatError) throw err;
      const robinhoodCode = robinhoodFormatErrorCode(err);
      if (robinhoodCode) throw new ImportFormatError(robinhoodCode);
      const structureCode = csvStructureErrorCode(err);
      if (structureCode) throw new ImportFormatError(structureCode);
      throw err;
    }
  }

  throwFormatError("unsupportedFormats");
}

function isCoinbaseCsv(text: string): boolean {
  const header = text.split(/\r?\n/, 1)[0]?.toLowerCase() ?? "";
  return (
    header.includes("quantity transacted") && header.includes("spot price")
  );
}

function robinhoodFormatErrorCode(
  err: unknown,
): "robinhoodEuQuantity" | "robinhoodNoRows" | null {
  if (!(err instanceof Error)) return null;
  if (err.message === ROBINHOOD_EU_QUANTITY_ERROR) return "robinhoodEuQuantity";
  if (err.message === ROBINHOOD_NO_ROWS_ERROR) return "robinhoodNoRows";
  return null;
}

function csvStructureErrorCode(
  err: unknown,
): "csvInvalid" | "csvNeedsDateColumn" | "csvNeedsTypeColumn" | null {
  if (!(err instanceof Error)) return null;
  if (/transaction type column/i.test(err.message)) return "csvNeedsTypeColumn";
  if (/date column/i.test(err.message)) return "csvNeedsDateColumn";
  if (
    /header row|data row|No importable rows|No importable transaction|No importable eToro/i.test(
      err.message,
    )
  ) {
    return "csvInvalid";
  }
  return null;
}

function prepareCsvImport(
  source: File,
  buffer: ArrayBuffer,
  broker: BrokerPresetId,
  detected: boolean,
  options?: {
    columnMapping?: CsvColumnMapping;
    cashMode?: boolean;
  },
): BrokerImportPrepResult {
  const text = decodeText(buffer);
  const defaultAccount = defaultAccountForBroker(broker);

  // Holdings snapshot — not trades. Do this before Volksbank / generic mapping
  // so captains see a specific “export Depotumsätze” error, not a format hint.
  if (
    isVolksbankDepotbestandCsv(text) ||
    (isDepotbestandFilename(source.name) && !isVolksbankCsv(text))
  ) {
    throw new ImportFormatError("depotbestandNotTrades");
  }

  // A checking-account export must not become Activity rows.
  // Cash-balance uploads (cashMode) keep their own mapper.
  if (
    !options?.cashMode &&
    detectImportFileLane(source.name, text) === "cash"
  ) {
    throw new ImportFormatError("bankStatementFile");
  }

  if (broker === "volksbank" || isVolksbankCsv(text)) {
    const rows = parseVolksbankCsv(text, defaultAccount);
    const converted = buildWestaraImportFromBrokerRows(rows, {
      defaultAccount,
      source: parseVolksbankSourceAccount(text, source.name) ?? undefined,
    });
    return {
      file: westaraImportFileFromBuffer(converted, source.name, source),
      broker: "volksbank",
      detected: detected || broker === "volksbank",
      converted: true,
      rowCount: rows.length,
      notice: {
        key: "brokerMapped",
        params: { count: rows.length },
      },
    };
  }

  if (broker === "trade_republic" || isTradeRepublicCsv(text)) {
    const account = defaultAccountForBroker("trade_republic");
    const rows = parseTradeRepublicCsv(text, account);
    const converted = buildWestaraImportFromBrokerRows(rows, {
      defaultAccount: account,
    });
    return {
      file: westaraImportFileFromBuffer(converted, source.name, source),
      broker: "trade_republic",
      detected: detected || broker === "trade_republic",
      converted: true,
      rowCount: rows.length,
      notice: {
        key: "brokerMapped",
        params: { count: rows.length },
      },
    };
  }

  if (broker === "comdirect" || isComdirectCsv(text)) {
    const account = defaultAccountForBroker("comdirect");
    const rows = parseComdirectCsv(text, account);
    const converted = buildWestaraImportFromBrokerRows(rows, {
      defaultAccount: account,
    });
    return {
      file: westaraImportFileFromBuffer(converted, source.name, source),
      broker: "comdirect",
      detected: detected || broker === "comdirect",
      converted: true,
      rowCount: rows.length,
      notice: {
        key: "brokerMapped",
        params: { count: rows.length },
      },
    };
  }

  if (broker === "interactive_brokers" || isIbkrCsv(text)) {
    const account = defaultAccountForBroker("interactive_brokers");
    const parsed = parseIbkrCsvWithMeta(text, account);
    const converted = buildWestaraImportFromBrokerRows(parsed.rows, {
      defaultAccount: account,
    });
    return {
      file: westaraImportFileFromBuffer(converted, source.name, source),
      broker: "interactive_brokers",
      detected: detected || broker === "interactive_brokers",
      converted: true,
      rowCount: parsed.rows.length,
      notice: {
        key: "brokerMapped",
        params: { count: parsed.rows.length },
      },
    };
  }

  if (broker === "etoro" || isEtoroCsv(text)) {
    const account = defaultAccountForBroker("etoro");
    const parsed = parseEtoroCsvWithMeta(text, account);
    const converted = buildWestaraImportFromBrokerRows(parsed.rows, {
      defaultAccount: account,
    });
    return {
      file: westaraImportFileFromBuffer(converted, source.name, source),
      broker: "etoro",
      detected: detected || broker === "etoro",
      converted: true,
      rowCount: parsed.rows.length,
      notice: etoroPrepNotice(
        parsed.rows.length,
        totalEtoroSkipped(parsed.skipped),
      ),
    };
  }

  if (isCoinbaseCsv(text)) {
    throw new ImportFormatError("notRobinhoodFile");
  }

  if (broker === "robinhood" || isRobinhoodCsv(text, source.name)) {
    const account = defaultAccountForBroker("robinhood");
    const parsed = parseRobinhoodCsvWithMeta(text, account, {
      filename: source.name,
    });
    const converted = buildWestaraImportFromBrokerRows(parsed.rows, {
      defaultAccount: account,
    });
    return {
      file: westaraImportFileFromBuffer(converted, source.name, source),
      broker: "robinhood",
      detected: detected || broker === "robinhood",
      converted: true,
      rowCount: parsed.rows.length,
      notice: robinhoodPrepNotice(
        parsed.rows.length,
        totalRobinhoodSkipped(parsed.skipped),
      ),
    };
  }

  const parsed = parseGenericCsv(text, {
    mapping: options?.columnMapping,
    defaultAccount,
    cashMode: options?.cashMode,
  });
  const converted = buildWestaraImportFromBrokerRows(parsed.rows, {
    defaultAccount,
  });
  return {
    file: westaraImportFileFromBuffer(converted, source.name, source),
    broker: broker === "auto" ? "other" : broker,
    detected,
    converted: true,
    rowCount: parsed.rows.length,
    columnMapping: parsed.mapping,
    notice: {
      key: "csvMapped",
      params: { count: parsed.rows.length },
    },
  };
}

function robinhoodPrepNotice(count: number, skipped: number): ImportPrepNotice {
  if (skipped <= 0) {
    return { key: "robinhoodMapped", params: { count } };
  }
  return { key: "robinhoodMappedSkipped", params: { count, skipped } };
}

function etoroPrepNotice(count: number, skipped: number): ImportPrepNotice {
  if (skipped <= 0) {
    return { key: "etoroMapped", params: { count } };
  }
  return { key: "etoroMappedSkipped", params: { count, skipped } };
}

function looksLikeJsonBuffer(buffer: ArrayBuffer): boolean {
  const bytes = new Uint8Array(buffer);
  let i = 0;
  // Skip UTF-8 BOM
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) i = 3;
  while (
    i < bytes.length &&
    (bytes[i] === 0x20 ||
      bytes[i] === 0x0a ||
      bytes[i] === 0x0d ||
      bytes[i] === 0x09)
  ) {
    i += 1;
  }
  return bytes[i] === 0x7b /* { */ || bytes[i] === 0x5b /* [ */;
}
