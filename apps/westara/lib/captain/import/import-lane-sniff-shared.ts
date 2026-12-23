/**
 * Tell a depot export from a checking-account statement.
 * Unknown files stay null so the chosen door keeps its current parser.
 * `classifyImportFile*` powers the drop-first unified import router (lane,
 * ambiguous 2-choice prompt, or unsupported file guidance).
 * Client-safe. No network, no DB.
 */

import { unzipSync } from "fflate";

import {
  decodeImportedFileBuffer,
  decodeImportedText,
} from "@/lib/captain/import/import-text-encoding-shared";

/** Matches the import wizard doors. */
export type ImportFileLane = "portfolio" | "cash";

export type ImportUnsupportedReason = "pdf" | "spreadsheet" | "other";

export type ImportFileClassification =
  | { kind: "lane"; lane: ImportFileLane }
  | { kind: "ambiguous" }
  | { kind: "unsupported"; reason: ImportUnsupportedReason };

const SAMPLE_BYTES = 64_000;
const MAX_ZIP_SNIFF_BYTES = 15 * 1024 * 1024;

const SPREADSHEET_EXTENSIONS = new Set([
  ".xlsx",
  ".xlsm",
  ".xls",
  ".xlsb",
  ".ods",
  ".numbers",
]);

const OTHER_UNSUPPORTED_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".heic",
  ".gif",
  ".svg",
  ".bmp",
  ".doc",
  ".docx",
  ".pages",
  ".rtf",
  ".ppt",
  ".pptx",
  ".mp3",
  ".mp4",
  ".mov",
  ".avi",
  ".exe",
  ".dmg",
  ".pkg",
]);

const STATEMENT_MARKERS = [
  "verwendungszweck",
  "zahlungsbeteiligter",
  "auftragskonto",
  "beguenstigter",
  "zahlungspflichtiger",
  "empfaenger",
  "auftraggeber",
  "buchungstext",
  "umsatzart",
  "payment reference",
  "payee",
  "partner name",
  "account name",
  "kontonummer",
  "iban",
  "saldo",
  "wertstellung",
  "counterparty",
  "merchant",
  "transferwise id",
  "running balance",
  "payment type",
  "glaeubiger",
  "mandatsreferenz",
  "kundenreferenz",
  "end-to-end",
  "soll",
  "haben",
] as const;

function fileExtension(filename: string): string {
  const lower = filename.trim().toLowerCase();
  const dot = lower.lastIndexOf(".");
  return dot >= 0 ? lower.slice(dot) : "";
}

function foldHeader(value: string): string {
  return value
    .trim()
    .normalize("NFC")
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss");
}

function splitRecord(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (char === delimiter && !inQuotes) {
      cells.push(foldHeader(current));
      current = "";
      continue;
    }
    current += char;
  }
  cells.push(foldHeader(current));
  return cells.filter((cell) => cell.length > 0);
}

function delimiterOf(line: string): string {
  const semicolons = (line.match(/;/g) ?? []).length;
  const commas = (line.match(/,/g) ?? []).length;
  const tabs = (line.match(/\t/g) ?? []).length;
  if (tabs >= semicolons && tabs >= commas && tabs > 0) return "\t";
  if (semicolons >= commas && semicolons > 0) return ";";
  return ",";
}

function looksLikeHeader(cells: string[]): boolean {
  if (cells.length < 3) return false;
  if (cells.some((cell) => /\d{1,2}[./]\d{1,2}[./]\d{2,4}/.test(cell))) {
    return false;
  }
  if (cells.some((cell) => /^-?\d{1,3}(\.\d{3})*,\d{2}$/.test(cell))) {
    return false;
  }
  return (
    cells.filter((cell) => cell.length > 0 && cell.length <= 80).length >= 3
  );
}

function hasDateCell(cells: string[]): boolean {
  return cells.some((cell) => {
    if (cell === "date" || cell === "datum" || cell === "valuta") return true;
    if (
      cell.includes("buchungstag") ||
      cell.includes("valutadatum") ||
      cell.includes("wertstellung") ||
      cell.includes("buchungsdatum")
    ) {
      return true;
    }
    if (
      cell.includes("completed date") ||
      cell.includes("started date") ||
      cell.includes("booking date") ||
      cell.includes("value date") ||
      cell.includes("transaction date")
    ) {
      return true;
    }
    return cell.endsWith("datum") && cell.length <= 24;
  });
}

function hasAmountCell(cells: string[]): boolean {
  const hasSingleAmount = cells.some((cell) => {
    if (
      cell === "betrag" ||
      cell === "amount" ||
      cell === "umsatz" ||
      cell.startsWith("umsatz in ") ||
      cell === "soll" ||
      cell === "haben" ||
      cell === "debit" ||
      cell === "credit"
    ) {
      return true;
    }
    if (cell.includes("betrag")) return true;
    return (
      cell.startsWith("amount") ||
      cell.includes("source amount") ||
      cell.includes("target amount") ||
      cell.includes("paid out") ||
      cell.includes("paid in")
    );
  });
  return hasSingleAmount;
}

function hasInstrumentIdColumn(cells: string[]): boolean {
  return cells.some(
    (cell) =>
      cell === "wkn" ||
      cell === "isin" ||
      cell.includes("wkn") ||
      cell.includes("isin"),
  );
}

function isStrongBrokerHeader(cells: string[]): boolean {
  const joined = cells.join(" ");
  if (
    joined.includes("wertpapier") ||
    joined.includes("geschaeftsart") ||
    joined.includes("depotumsatz") ||
    joined.includes("depotbestand") ||
    joined.includes("ausfuehrungskurs") ||
    joined.includes("stueckzahl")
  ) {
    return true;
  }
  if (joined.includes("asset name") && joined.includes("number of shares")) {
    return true;
  }
  if (
    joined.includes("position id") &&
    (joined.includes("open rate") || joined.includes("close rate"))
  ) {
    return true;
  }
  if (joined.includes("activity date") && joined.includes("trans code")) {
    return true;
  }
  if (
    joined.includes("transaction date") &&
    cells.includes("asset") &&
    cells.includes("quantity") &&
    (cells.includes("price") || joined.includes("fiat currency"))
  ) {
    return true;
  }
  if (joined.includes("tradeprice") && joined.includes("tradedate")) {
    return true;
  }
  return (
    joined.includes("clientaccountid") ||
    joined.includes("ibexecid") ||
    joined.includes("ibcommission") ||
    joined.includes("asset class") ||
    joined.includes("assetclass")
  );
}

function isGenericBrokerTradeHeader(cells: string[]): boolean {
  const hasInstrument = cells.some(
    (cell) =>
      cell === "symbol" ||
      cell === "ticker" ||
      cell === "asset" ||
      cell === "instrument" ||
      cell === "security" ||
      cell === "wkn" ||
      cell === "isin",
  );
  if (!hasInstrument) return false;
  const hasQuantity = cells.some(
    (cell) =>
      cell === "qty" ||
      cell === "quantity" ||
      cell === "shares" ||
      cell === "units" ||
      cell === "stueck" ||
      cell === "anzahl",
  );
  const hasPrice = cells.some(
    (cell) =>
      cell === "price" ||
      cell === "kurs" ||
      cell === "tradeprice" ||
      cell === "unit price" ||
      cell === "open rate",
  );
  return hasQuantity && (hasPrice || hasAmountCell(cells));
}

function isBrokerHeader(cells: string[]): boolean {
  return hasInstrumentIdColumn(cells) || isStrongBrokerHeader(cells);
}

function isStatementShaped(cells: string[]): boolean {
  if (!hasDateCell(cells) || !hasAmountCell(cells)) return false;
  return cells.some((cell) =>
    STATEMENT_MARKERS.some((marker) => cell.includes(marker)),
  );
}

function isStatementHeader(cells: string[]): boolean {
  const joined = cells.join(" ");
  if (
    (joined.includes("completed date") || joined.includes("started date")) &&
    cells.some((cell) => cell === "description" || cell.includes("description"))
  ) {
    return true;
  }
  // A giro file that also carries an ISIN column is still a statement.
  if (isStatementShaped(cells) && !isStrongBrokerHeader(cells)) return true;
  if (isBrokerHeader(cells)) return false;
  return false;
}

function isStatementZipName(filename: string): boolean {
  const folded = foldHeader(filename);
  if (!folded.endsWith(".zip")) return false;
  // Depotumsätze / Wertpapierumsätze stay broker files.
  // Folded ä/ü insert an "e" (Umsätze → umsaetze, Auszüge → auszuege).
  if (folded.includes("depot") || folded.includes("wertpapier")) return false;
  return /camt|auszue?g|umsae?tz|account[_ -]?statement/.test(folded);
}

function isCamtSample(sample: string): boolean {
  return (
    /camt\.05[23]/i.test(sample) || /bktocstmr(stmt|acctrpt)/i.test(sample)
  );
}

function isWestaraJson(filename: string, sample: string): boolean {
  if (!filename.trim().toLowerCase().endsWith(".json")) return false;
  return (
    sample.includes("westara.import") ||
    sample.includes("westara.captain.import") ||
    (/"transactionType"/.test(sample) && /"symbol"/.test(sample)) ||
    (/"transactions"/.test(sample) && /"transactionDate"/.test(sample))
  );
}

function headerLines(sample: string): string[][] {
  return sample
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .slice(0, 40)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => splitRecord(line, delimiterOf(line)))
    .filter(looksLikeHeader);
}

function detectUnsupportedExtension(
  filename: string,
): ImportUnsupportedReason | null {
  const ext = fileExtension(filename);
  if (ext === ".pdf") return "pdf";
  if (SPREADSHEET_EXTENSIONS.has(ext)) return "spreadsheet";
  if (OTHER_UNSUPPORTED_EXTENSIONS.has(ext)) return "other";
  return null;
}

function detectUnsupportedMagic(
  bytes: Uint8Array,
): ImportUnsupportedReason | null {
  if (bytes.byteLength < 4) return null;
  // %PDF-
  if (
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46
  ) {
    return "pdf";
  }
  // Legacy OLE spreadsheet (.xls)
  if (
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0
  ) {
    return "spreadsheet";
  }
  return null;
}

function classifyZipArchiveBytes(
  filename: string,
  bytes: Uint8Array,
): ImportFileClassification {
  try {
    const entries = unzipSync(bytes);
    const names = Object.keys(entries).filter(
      (entry) =>
        !entry.endsWith("/") &&
        !entry.startsWith("__MACOSX/") &&
        !entry.split("/").pop()?.startsWith("."),
    );

    // Renamed OpenXML spreadsheet (.xlsx saved as .zip)
    if (
      names.some((name) => name === "xl/workbook.xml") &&
      names.some((name) => name === "[Content_Types].xml")
    ) {
      return { kind: "unsupported", reason: "spreadsheet" };
    }

    for (const name of names) {
      if (!name.toLowerCase().endsWith(".xml")) continue;
      const entryBytes = entries[name];
      if (!entryBytes) continue;
      const head = decodeImportedText(
        entryBytes.subarray(0, Math.min(entryBytes.byteLength, 16_000)),
      );
      if (isCamtSample(head)) {
        return { kind: "lane", lane: "cash" };
      }
    }

    // Valid ZIP without CAMT XML: neither broker import nor CAMT ZIP parser
    // extracts CSV/JSON/other files from ZIPs — guide the user to unzip first.
    return { kind: "unsupported", reason: "other" };
  } catch {
    // Fall back to filename hints below for empty/synthetic test zips.
  }

  if (isStatementZipName(filename)) {
    return { kind: "lane", lane: "cash" };
  }
  return { kind: "unsupported", reason: "other" };
}

/**
 * `portfolio` = depot / broker activity.
 * `cash` = checking-account statement or CAMT.
 * `null` = not sure — keep the door the captain already chose.
 */
export function detectImportFileLane(
  filename: string,
  sample: string,
): ImportFileLane | null {
  const name = filename.trim();
  const lower = name.toLowerCase();
  if (
    lower.endsWith(".xlsx") ||
    lower.endsWith(".xlsm") ||
    lower.endsWith(".xls")
  ) {
    return null;
  }

  if (isCamtSample(sample)) return "cash";
  if (isStatementZipName(name)) return "cash";
  if (isWestaraJson(name, sample)) return "portfolio";

  const headers = headerLines(sample);
  const broker = headers.some(isStrongBrokerHeader);
  const cash = headers.some(isStatementHeader);
  if (broker && cash) return null;
  if (broker) return "portfolio";
  if (cash) return "cash";
  if (headers.some(hasInstrumentIdColumn)) return "portfolio";

  const preamble = foldHeader(sample.slice(0, 4_000));
  const foldedName = foldHeader(name);
  const depotTitle =
    preamble.includes("depotumsatzanzeige") ||
    preamble.includes("depotumsaetze") ||
    preamble.includes("depotbestand") ||
    /depotumsae?tz|depotbestand/.test(foldedName);
  if (depotTitle) return "portfolio";
  return null;
}

/**
 * Richer drop-first classification for the unified `/import` page:
 * - `unsupported`: clear guidance (PDF, Excel spreadsheet, image/doc)
 * - `lane`: confident auto-routing (`portfolio` or `cash`), including generic
 *   broker trade CSVs (`Symbol` + `Qty` + `Price`)
 * - `ambiguous`: ask the user in 1 click without losing the dropped file
 */
export function classifyImportFile(
  filename: string,
  sample: string,
): ImportFileClassification {
  const unsupportedExt = detectUnsupportedExtension(filename);
  if (unsupportedExt) {
    return { kind: "unsupported", reason: unsupportedExt };
  }
  if (sample.startsWith("%PDF-")) {
    return { kind: "unsupported", reason: "pdf" };
  }

  const ext = fileExtension(filename);
  if (ext === ".zip") {
    return isStatementZipName(filename)
      ? { kind: "lane", lane: "cash" }
      : { kind: "unsupported", reason: "other" };
  }

  const strictLane = detectImportFileLane(filename, sample);
  if (strictLane) {
    return { kind: "lane", lane: strictLane };
  }

  if (ext === ".xml" || ext === ".txt") {
    return { kind: "unsupported", reason: "other" };
  }

  const headers = headerLines(sample);
  const genericBroker = headers.some(isGenericBrokerTradeHeader);
  const cash = headers.some(isStatementHeader);
  if (genericBroker && !cash) {
    return { kind: "lane", lane: "portfolio" };
  }

  return { kind: "ambiguous" };
}

export async function detectImportFileLaneFromFile(
  file: File,
): Promise<ImportFileLane | null> {
  const lower = file.name.trim().toLowerCase();
  if (
    lower.endsWith(".xlsx") ||
    lower.endsWith(".xlsm") ||
    lower.endsWith(".xls")
  ) {
    return null;
  }
  if (lower.endsWith(".zip")) {
    const byName = detectImportFileLane(file.name, "");
    if (byName) return byName;
    if (file.size > 0 && file.size <= MAX_ZIP_SNIFF_BYTES) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const classified = classifyZipArchiveBytes(file.name, bytes);
      return classified.kind === "lane" ? classified.lane : null;
    }
    return null;
  }
  const buffer = await file.arrayBuffer();
  const slice =
    buffer.byteLength > SAMPLE_BYTES ? buffer.slice(0, SAMPLE_BYTES) : buffer;
  return detectImportFileLane(file.name, decodeImportedFileBuffer(slice));
}

export async function classifyImportFileFromFile(
  file: File,
): Promise<ImportFileClassification> {
  const unsupportedExt = detectUnsupportedExtension(file.name);
  if (unsupportedExt) {
    return { kind: "unsupported", reason: unsupportedExt };
  }

  const lower = file.name.trim().toLowerCase();
  if (lower.endsWith(".zip")) {
    if (file.size > 0 && file.size <= MAX_ZIP_SNIFF_BYTES) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      return classifyZipArchiveBytes(file.name, bytes);
    }
    return isStatementZipName(file.name)
      ? { kind: "lane", lane: "cash" }
      : { kind: "unsupported", reason: "other" };
  }

  const buffer = await file.arrayBuffer();
  const magic = detectUnsupportedMagic(
    new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 8)),
  );
  if (magic) {
    return { kind: "unsupported", reason: magic };
  }

  const slice =
    buffer.byteLength > SAMPLE_BYTES ? buffer.slice(0, SAMPLE_BYTES) : buffer;
  return classifyImportFile(file.name, decodeImportedFileBuffer(slice));
}
