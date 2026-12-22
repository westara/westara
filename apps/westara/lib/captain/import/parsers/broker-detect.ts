/** Auto-detect broker/source from uploaded file bytes. */

import { decodeImportedText } from "@/lib/captain/import/import-text-encoding-shared";
import type { BrokerPresetId } from "@/lib/captain/import/parsers/broker-presets-shared";
import { isComdirectCsv } from "@/lib/captain/import/parsers/comdirect-parser";
import { isEtoroCsv } from "@/lib/captain/import/parsers/etoro-parser";
import { isIbkrCsv } from "@/lib/captain/import/parsers/ibkr-parser";
import { isRobinhoodCsv } from "@/lib/captain/import/parsers/robinhood-parser";
import { isTradeRepublicCsv } from "@/lib/captain/import/parsers/trade-republic-parser";
import { isVolksbankCsv } from "@/lib/captain/import/parsers/volksbank-parser";
import { isWestaraImportDocument } from "@/lib/captain/import/westara-import-document-shared";

function isCsvFilename(name: string): boolean {
  return name.trim().toLowerCase().endsWith(".csv");
}

function isJsonFilename(name: string): boolean {
  return name.trim().toLowerCase().endsWith(".json");
}

function decodeCsvSample(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(
    buffer.slice(0, Math.min(buffer.byteLength, 16_384)),
  );
  return decodeImportedText(bytes);
}

export function detectBrokerPreset(
  filename: string,
  buffer: ArrayBuffer,
): BrokerPresetId {
  // Westara multi-sheet import JSON / logbook restore — stay on auto.
  if (isWestaraImportDocument(buffer) || isJsonFilename(filename)) {
    return "auto";
  }
  if (isCsvFilename(filename)) {
    const text = decodeCsvSample(buffer);
    if (isVolksbankCsv(text)) return "volksbank";
    if (isComdirectCsv(text)) return "comdirect";
    if (isTradeRepublicCsv(text)) return "trade_republic";
    if (isEtoroCsv(text)) return "etoro";
    if (isIbkrCsv(text)) return "interactive_brokers";
    if (isRobinhoodCsv(text, filename)) return "robinhood";
    // DEGIRO / unknown → generic CSV mapper
    return "other";
  }
  return "other";
}
