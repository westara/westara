/** Client-safe bank statement detection and parsing (Revolut, German banks, Wise, N26, generic).
 * Supports CSV and CAMT.052 (interim) / CAMT.053 (statement) XML and ZIPs from SEPA banks.
 */

import {
  isValidIbanFormat,
  normalizeIban,
} from "@/lib/captain/accounts/account-iban-shared";
import {
  parseCamt,
  parseCamtZip,
} from "@/lib/captain/ai/bank-camt-parsers-shared";
import {
  deutscheBankAmount,
  isDeutscheBankPostbankFormat,
  isDeutscheBankPostbankHeader,
  padGermanDate,
  readDeutscheBankFooterBalance,
  readDeutscheBankPreamble,
} from "@/lib/captain/ai/bank-csv-deutsche-bank-postbank-shared";
import {
  type BankCsvIssue,
  columnIndex,
  describeMissingTable,
  detectDelimiter,
  expandBankCsvYear,
  findBookingTable,
  isBookingTableHeader,
  isPendingBankCsvRow,
  normalizeHeader,
  parseBankCsvAmount,
  parseCsvLine,
  reportableColumns,
} from "@/lib/captain/ai/bank-csv-layout-shared";
import {
  type BankCsvPrintedBalance,
  readBankCsvPrintedBalance,
} from "@/lib/captain/ai/bank-csv-printed-balance-shared";
import {
  assignBankCsvFileOccurrences,
  type BankCsvRefSource,
  generateImportHash,
} from "@/lib/captain/ai/bank-csv-types-shared";
import { resolveBankBookingDisplay } from "@/lib/captain/budget/bank-booking-identity-shared";
import { cashWithdrawalBookingMemo } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import { parseGermanDateInput } from "@/lib/captain/core/date-input-shared";
import { decodeImportedFileBuffer } from "@/lib/captain/import/import-text-encoding-shared";

export type BankCsvFormat =
  | "revolut"
  | "n26"
  | "wise"
  | "commerzbank"
  | "deutsche-bank"
  | "postbank"
  | "sparkasse"
  | "volksbank"
  | "dkb"
  | "ing"
  | "comdirect"
  | "generic"
  | "camt052"
  | "camt053";

export type ParsedBankTransaction = {
  id: string;
  date: string;
  description: string;
  /**
   * Legacy content-hash key (CAMT remittance / German counterpart).
   * Persist uses this so re-import does not duplicate after title/memo split.
   */
  hashDescription?: string;
  ref?: string;
  refSource?: BankCsvRefSource;
  occurrence?: number;
  amount: number;
  currency: string;
  flow: "expense" | "income";
};

/**
 * Statement-level metadata from CAMT (balances + period).
 * Used for "Statement check" integrity — not present on plain CSV.
 */
export type BankStatementMeta = {
  /** Opening booked balance (OPBD / PRCD), signed. */
  opening: number | null;
  /** Closing booked balance (CLBD), signed. */
  closing: number | null;
  currency: string | null;
  /** Statement period start YYYY-MM-DD when present. */
  periodStart: string | null;
  /** Statement period end YYYY-MM-DD when present. */
  periodEnd: string | null;
  /** Account IBAN when present. */
  iban: string | null;
  /**
   * Human account label from CAMT when present.
   * Prefer Acct/Nm (product/nickname); fall back to Acct/Ownr/Nm (holder).
   */
  accountName: string | null;
  /** Servicer bank name (FinInstnId/Nm) — not the holder. */
  institutionName: string | null;
};

export type ParseBankCsvResult = {
  format: BankCsvFormat;
  transactions: ParsedBankTransaction[];
  errors: string[];
  delimiter: "," | ";" | "\t";
  /**
   * Statement envelope: CAMT balances + IBAN, or CSV own-account identity
   * (IBAN / product name) when unique. Null when the file has no usable identity.
   */
  statement?: BankStatementMeta | null;
  /**
   * Account balance the bank printed above the booking table, with its own
   * day. Not a statement closing: the file has no opening to check it against.
   */
  printedBalance?: BankCsvPrintedBalance | null;
  /**
   * True when the upload spans multiple statements/accounts
   * (e.g. multi-XML ZIP). Integrity is deferred — do not treat as single period.
   */
  multiStatement?: boolean;
  /** Why the file gave no bookings. Set only when `transactions` is empty. */
  issue?: BankCsvIssue;
  /** Dated lines left out because their amount is not readable. */
  unreadRowCount?: number;
  /** Lines the bank marks as announced, not booked. Left out on purpose. */
  pendingRowCount?: number;
  /** Lines below a second list in the same file. Left out, never mixed in. */
  otherListRowCount?: number;
};

const FORMAT_LABELS: Record<BankCsvFormat, string> = {
  revolut: "Revolut",
  n26: "N26",
  wise: "Wise",
  commerzbank: "Commerzbank",
  "deutsche-bank": "Deutsche Bank",
  postbank: "Postbank",
  sparkasse: "Sparkasse",
  volksbank: "VR / Volksbank",
  dkb: "DKB",
  ing: "ING",
  comdirect: "comdirect",
  generic: "Generic export",
  camt052: "CAMT.052",
  camt053: "CAMT.053",
};

const GENERIC_GERMAN_BUCHUNGSTEXT =
  /^(kartenzahlung|basislastschrift|überweisungsgutschr|ueberweisungsgutschr|dauerauftrag|sepa|effekten|abschluss|dividende|gutschrift|lastschrift|zahlung|entgelt|gebühr|gebuehr)/i;

export function bankFormatLabel(format: BankCsvFormat): string {
  return FORMAT_LABELS[format];
}

export function isCamtFormat(format: BankCsvFormat): boolean {
  return format === "camt052" || format === "camt053";
}

export function getCamtDisplayLabel(format: BankCsvFormat): string {
  if (format === "camt052") return "CAMT.052 • Intraday";
  if (format === "camt053") return "CAMT.053 • Statement";
  return FORMAT_LABELS[format];
}

export function getFormatBadgeText(format: BankCsvFormat): string {
  if (isCamtFormat(format)) {
    return getCamtDisplayLabel(format);
  }
  return bankFormatLabel(format);
}

function indexOfHeader(headers: string[], ...candidates: string[]): number {
  for (const candidate of candidates) {
    const idx = headers.findIndex((h) => h.includes(candidate));
    if (idx >= 0) return idx;
  }
  return -1;
}

function merchantFromVerwendungszweck(purpose: string): string | null {
  const trimmed = purpose.trim();
  if (!trimmed) return null;
  const slashPart = trimmed.split("/")[0]?.trim();
  if (slashPart && slashPart.length > 2 && !/^\d/.test(slashPart)) {
    return slashPart.replace(/\s+/g, " ").slice(0, 120);
  }
  const words = trimmed.split(/\s+/).slice(0, 6).join(" ");
  return words.length > 2 ? words : trimmed.slice(0, 120);
}

function categorizationHintFromPurpose(
  purpose: string,
  bookingType: string,
): string | null {
  const combined = `${purpose} ${bookingType}`.toLowerCase();
  if (
    /visa abrechnung|kkv|mastercard abrechnung|kreditkartenabrechnung|credit card/.test(
      combined,
    )
  ) {
    return "credit card settlement";
  }
  if (
    /umbuchung|intern|eigen.*konto|kontowechsel|festgeld|tagesgeld|eigene überweisung|eigene ueberweisung/.test(
      combined,
    )
  ) {
    return "internal account transfer";
  }
  return null;
}

function cellAt(cells: string[], idx: number): string | null {
  if (idx < 0) return null;
  return (cells[idx] ?? "").trim() || null;
}

function headerLooksLikeCounterparty(header: string): boolean {
  return (
    header.includes("zahlungsbeteiligter") ||
    header.includes("empfänger") ||
    header.includes("empfaenger") ||
    header.includes("beguenstigter") ||
    header.includes("begünstigter") ||
    header.includes("auftraggeber")
  );
}

/**
 * Own-account IBAN column — Auftragskonto only.
 * Never Empfänger / Zahlungsbeteiligter, and never N26 "Account number"
 * or a bare "IBAN" column (those are payee fields).
 */
function headerIsOwnAccountIban(header: string): boolean {
  if (headerLooksLikeCounterparty(header)) return false;
  if (!header.includes("auftragskonto")) return false;
  return header.includes("iban") || header === "auftragskonto";
}

/** Product / nickname of the own Giro (Bezeichnung Auftragskonto). */
function headerIsOwnAccountName(header: string): boolean {
  if (headerLooksLikeCounterparty(header)) return false;
  return header.includes("bezeichnung auftragskonto");
}

/**
 * Unique own-account IBAN + name from CSV Auftragskonto columns.
 * Mixed IBANs / names return nulls — never guess among accounts.
 */
export function extractCsvOwnAccountIdentity(
  headers: readonly string[],
  rows: readonly string[][],
): { iban: string | null; accountName: string | null } {
  const ibanIdx = headers
    .map((header, idx) => (headerIsOwnAccountIban(header) ? idx : -1))
    .filter((idx) => idx >= 0);
  const nameIdx = headers
    .map((header, idx) => (headerIsOwnAccountName(header) ? idx : -1))
    .filter((idx) => idx >= 0);

  const ibans = new Set<string>();
  const names = new Set<string>();
  for (const cells of rows) {
    for (const idx of ibanIdx) {
      const iban = normalizeIban(cellAt(cells, idx));
      if (iban && isValidIbanFormat(iban)) ibans.add(iban);
    }
    for (const idx of nameIdx) {
      const name = cellAt(cells, idx);
      if (name) names.add(name.replace(/\s+/g, " ").trim());
    }
  }

  return {
    iban: ibans.size === 1 ? ([...ibans][0] ?? null) : null,
    accountName: names.size === 1 ? ([...names][0] ?? null) : null,
  };
}

function csvStatementFromIdentity(
  format: BankCsvFormat,
  identity: { iban: string | null; accountName: string | null },
): BankStatementMeta | null {
  if (!identity.iban && !identity.accountName) return null;
  return {
    opening: null,
    closing: null,
    currency: "EUR",
    periodStart: null,
    periodEnd: null,
    iban: identity.iban,
    accountName: identity.accountName,
    institutionName: format === "generic" ? null : bankFormatLabel(format),
  };
}

function headerIsCombinedOtherParty(header: string): boolean {
  const hasOriginator = header.includes("auftraggeber");
  const hasCounterparty =
    header.includes("empfänger") ||
    header.includes("empfaenger") ||
    header.includes("beguenstigter") ||
    header.includes("begünstigter") ||
    header.includes("zahlungspflichtiger");
  return hasOriginator && hasCounterparty;
}

/**
 * Other party for display. Combined columns (Zahlungsbeteiligter,
 * Beguenstigter/Zahlungspflichtiger, Auftraggeber/Empfänger) are already
 * flipped by the bank. Split Auftraggeber + Empfänger follow the booking
 * sign: debit → Empfänger, credit → Auftraggeber.
 */
function germanDisplayCounterpart(
  cells: string[],
  headers: string[],
  signedAmount: number,
): string | null {
  const otherIdx = indexOfHeader(
    headers,
    "name zahlungsbeteiligter",
    "zahlungsbeteiligter",
    "beguenstigter",
    "begünstigter",
    "zahlungspflichtiger",
  );
  if (otherIdx >= 0) return cellAt(cells, otherIdx);

  const combinedIdx = headers.findIndex((h) => headerIsCombinedOtherParty(h));
  if (combinedIdx >= 0) return cellAt(cells, combinedIdx);

  const payeeIdx = indexOfHeader(headers, "empfänger", "empfaenger");
  // DKB names the two sides "Zahlungspflichtige*r" and "Zahlungsempfänger*in".
  const originatorIdx = headers.findIndex(
    (h) =>
      (h.includes("auftraggeber") || h.startsWith("zahlungspflichtige*")) &&
      !headerIsCombinedOtherParty(h),
  );

  if (payeeIdx >= 0 && originatorIdx >= 0 && payeeIdx !== originatorIdx) {
    const preferred = signedAmount < 0 ? payeeIdx : originatorIdx;
    return (
      cellAt(cells, preferred) ||
      cellAt(cells, payeeIdx) ||
      cellAt(cells, originatorIdx)
    );
  }
  if (payeeIdx >= 0) return cellAt(cells, payeeIdx);
  if (originatorIdx >= 0) return cellAt(cells, originatorIdx);
  return null;
}

/** Pre-split hash still uses the historical counterpart columns. */
function germanLegacyHashCounterpart(
  cells: string[],
  headers: string[],
): string | null {
  const idx = indexOfHeader(
    headers,
    "name zahlungsbeteiligter",
    "zahlungsbeteiligter",
    "auftraggeber",
    "empfänger",
    "empfaenger",
  );
  return cellAt(cells, idx);
}

function headerIsPurposeColumn(header: string): boolean {
  return (
    header.includes("verwendungszweck") ||
    header === "svwz" ||
    header.startsWith("svwz ") ||
    header.endsWith(" svwz") ||
    header.includes("zahlungsreferenz")
  );
}

/** Join Verwendungszweck 1/2 / SVWZ. Hash still uses the first column only. */
function germanDisplayPurpose(
  cells: string[],
  headers: string[],
): string | null {
  const parts: string[] = [];
  headers.forEach((header, idx) => {
    if (!headerIsPurposeColumn(header)) return;
    const value = cellAt(cells, idx);
    if (!value) return;
    if (parts.some((part) => part.toLowerCase() === value.toLowerCase())) {
      return;
    }
    parts.push(value);
  });
  return parts.length > 0 ? parts.join(" ") : null;
}

function germanBankBookingIdentity(
  cells: string[],
  headers: string[],
  signedAmount: number,
): {
  counterpart: string | null;
  purpose: string | null;
  bookingType: string | null;
} {
  const buchungstext = cellAt(cells, indexOfHeader(headers, "buchungstext"));
  const umsatzart = cellAt(cells, indexOfHeader(headers, "umsatzart"));
  const textIsAtm = Boolean(
    buchungstext && cashWithdrawalBookingMemo(buchungstext),
  );
  const artIsAtm = Boolean(umsatzart && cashWithdrawalBookingMemo(umsatzart));
  let bookingType = buchungstext ?? umsatzart;
  let purpose = germanDisplayPurpose(cells, headers);
  // Commerzbank keeps the machine in Umsatzart and the card line in Buchungstext.
  if (!textIsAtm && artIsAtm) {
    bookingType = umsatzart;
    if (!purpose && buchungstext) purpose = buchungstext;
  }

  return {
    counterpart: germanDisplayCounterpart(cells, headers, signedAmount),
    purpose,
    bookingType,
  };
}

/**
 * comdirect packs the other party and the purpose into one Buchungstext:
 * "Auftraggeber: … Buchungstext: …" (or "Empfänger: … Kto/IBAN: … ").
 */
function comdirectBookingIdentity(
  cells: string[],
  headers: string[],
): {
  counterpart: string | null;
  purpose: string | null;
  bookingType: string | null;
} {
  const text = cellAt(cells, indexOfHeader(headers, "buchungstext")) ?? "";
  const label = "(?:Auftraggeber|Empfänger|Kto/IBAN|BLZ/BIC|Buchungstext):";
  const part = (name: string) =>
    text
      .match(new RegExp(`(?:${name}):\\s*(.*?)\\s*(?=${label}|$)`, "i"))?.[1]
      ?.trim() || null;
  const purpose = part("Buchungstext");
  return {
    counterpart: part("Auftraggeber|Empfänger"),
    purpose: purpose ?? (text || null),
    bookingType: cellAt(cells, indexOfHeader(headers, "vorgang")),
  };
}

function germanDateColumn(headers: readonly string[]): number {
  return columnIndex(
    headers,
    ["buchungstag", "buchungsdatum", "buchung", "datum"],
    ["buchungstag", "buchungsdatum", "datum", "valuta"],
  );
}

/** Pre-title/memo description — keep hashing on this so re-import stays stable. */
function buildGermanBankHashDescription(
  cells: string[],
  headers: string[],
): string {
  const purposeIdx = indexOfHeader(headers, "verwendungszweck");
  const typeIdx = indexOfHeader(headers, "buchungstext", "umsatzart");
  const counterpart = germanLegacyHashCounterpart(cells, headers);
  const purpose = cellAt(cells, purposeIdx);
  const bookingType = cellAt(cells, typeIdx);
  const categorizationHint = categorizationHintFromPurpose(
    purpose ?? "",
    bookingType ?? "",
  );

  if (counterpart && categorizationHint) {
    return `${counterpart} — ${categorizationHint}`;
  }
  if (counterpart) return counterpart;
  if (bookingType && !GENERIC_GERMAN_BUCHUNGSTEXT.test(bookingType)) {
    return bookingType;
  }
  const fromPurpose = purpose ? merchantFromVerwendungszweck(purpose) : null;
  if (fromPurpose) return fromPurpose;
  if (bookingType) return bookingType;
  if (purpose) return purpose.slice(0, 120);
  return "Bank transfer";
}

export function detectBankFormat(headers: string[]): BankCsvFormat {
  if (isDeutscheBankPostbankHeader(headers)) return "deutsche-bank";
  const joined = headers.join(" ");
  if (joined.includes("completed date") && joined.includes("description")) {
    return "revolut";
  }
  if (
    (joined.includes("payee") || headers.includes("partner name")) &&
    joined.includes("amount (eur)")
  ) {
    return "n26";
  }
  if (
    joined.includes("direction") &&
    (joined.includes("amount before fees") || joined.includes("target amount"))
  ) {
    return "wise";
  }
  if (
    joined.includes("zahlungspflichtige*r") &&
    joined.includes("zahlungsempfänger*in")
  ) {
    return "dkb";
  }
  if (headers.includes("buchung") && headers.includes("wertstellungsdatum")) {
    return "ing";
  }
  if (joined.includes("buchungstag") && joined.includes("umsatz in ")) {
    return "comdirect";
  }
  if (
    headers.includes("auftragskonto") &&
    joined.includes("beguenstigter/zahlungspflichtiger")
  ) {
    return "sparkasse";
  }
  if (joined.includes("buchungstag") && joined.includes("betrag")) {
    if (
      joined.includes("zahlungsbeteiligter") ||
      joined.includes("auftragskonto")
    ) {
      return "volksbank";
    }
    return joined.includes("sparkasse") ? "sparkasse" : "commerzbank";
  }
  if (joined.includes("datum") && joined.includes("betrag")) {
    return "sparkasse";
  }
  return "generic";
}

function rowToTransaction(
  cells: string[],
  format: BankCsvFormat,
  headers: string[],
  lineNo: number,
): { tx: ParsedBankTransaction | null; error?: string } {
  const makeId = (txData?: {
    date: string;
    amount: number;
    description: string;
    flow: "expense" | "income";
  }) => {
    if (txData) {
      const base = generateImportHash(txData)
        .replace(/^bankcsv:/, "")
        .slice(0, 16);
      return `bankcsv:${base}-${lineNo}`;
    }
    return `row-${lineNo}-${cells[0]?.slice(0, 8) ?? "x"}`;
  };

  if (format === "revolut") {
    const dateIdx = indexOfHeader(headers, "completed date", "started date");
    const descIdx = indexOfHeader(headers, "description");
    const amountIdx = indexOfHeader(headers, "amount");
    const currencyIdx = indexOfHeader(headers, "currency");
    const typeIdx = indexOfHeader(headers, "type");
    const amount = parseBankCsvAmount(cells[amountIdx] ?? "", "decimal");
    if (amount == null)
      return { tx: null, error: `Line ${lineNo}: invalid amount` };
    const type = (cells[typeIdx] ?? "").toLowerCase();
    const flow: "expense" | "income" =
      amount < 0 || type.includes("card payment") || type.includes("fee")
        ? "expense"
        : amount > 0
          ? "income"
          : "expense";
    const raw = (cells[descIdx] ?? "").trim() || "Revolut";
    const resolved = resolveBankBookingDisplay({
      counterpart: raw,
      bookingType: cellAt(cells, typeIdx),
    });
    return {
      tx: {
        id: makeId(),
        date: cells[dateIdx] ?? "",
        description: resolved.payee,
        hashDescription: raw,
        amount: Math.abs(amount),
        currency: cells[currencyIdx] ?? "EUR",
        flow,
      },
    };
  }

  if (format === "n26") {
    const dateIdx = indexOfHeader(headers, "date");
    const descIdx = indexOfHeader(headers, "payee", "partner name");
    const refIdx = indexOfHeader(headers, "payment reference");
    const amountIdx = indexOfHeader(headers, "amount (eur)");
    const amount = parseBankCsvAmount(cells[amountIdx] ?? "", "decimal");
    if (amount == null)
      return { tx: null, error: `Line ${lineNo}: invalid amount` };
    const purpose = cellAt(cells, refIdx);
    const typeIdx = indexOfHeader(headers, "transaction type", "type");
    const named = cellAt(cells, descIdx);
    const resolved = resolveBankBookingDisplay({
      counterpart: named ?? (purpose ? null : "N26"),
      purpose,
      bookingType: cellAt(cells, typeIdx),
    });
    // A line without a partner (a fee) is known by its purpose.
    const payee = named ?? resolved.payee;
    return {
      tx: {
        id: makeId(),
        date: cells[dateIdx] ?? "",
        description: resolved.payee,
        hashDescription: payee,
        amount: Math.abs(amount),
        currency: "EUR",
        flow: amount < 0 ? "expense" : "income",
      },
    };
  }

  if (format === "wise") {
    const dateIdx = indexOfHeader(headers, "date");
    const merchantIdx = indexOfHeader(headers, "merchant", "target name");
    const descIdx = indexOfHeader(headers, "description");
    const amountIdx = indexOfHeader(
      headers,
      "amount",
      "amount before fees",
      "target amount",
    );
    const currencyIdx = indexOfHeader(headers, "currency", "target currency");
    const directionIdx = indexOfHeader(headers, "direction");
    const amount = parseBankCsvAmount(cells[amountIdx] ?? "", "decimal");
    if (amount == null)
      return { tx: null, error: `Line ${lineNo}: invalid amount` };
    const direction = (cells[directionIdx] ?? "").toLowerCase();
    const flow: "expense" | "income" =
      direction.includes("out") || amount < 0 ? "expense" : "income";
    const merchant = cellAt(cells, merchantIdx);
    const description = cellAt(cells, descIdx);
    const resolved = resolveBankBookingDisplay({
      counterpart: merchant || description,
      purpose:
        merchant && description && merchant !== description
          ? description
          : null,
    });
    return {
      tx: {
        id: makeId(),
        date: cells[dateIdx] ?? "",
        description: resolved.payee || "Wise transfer",
        hashDescription: merchant || description || "Wise transfer",
        amount: Math.abs(amount),
        currency: cells[currencyIdx] ?? "EUR",
        flow,
      },
    };
  }

  if (
    format === "commerzbank" ||
    isDeutscheBankPostbankFormat(format) ||
    format === "sparkasse" ||
    format === "volksbank" ||
    format === "dkb" ||
    format === "ing" ||
    format === "comdirect"
  ) {
    const dateIdx = germanDateColumn(headers);
    const amountIdx = columnIndex(
      headers,
      ["betrag"],
      ["betrag", "umsatz in ", "umsatz"],
    );
    const dbFormat = isDeutscheBankPostbankFormat(format);
    const amount = dbFormat
      ? deutscheBankAmount(cells, headers)
      : parseBankCsvAmount(cells[amountIdx] ?? "", "grouping");
    if (amount == null)
      return { tx: null, error: `Line ${lineNo}: invalid amount` };
    const identity =
      format === "comdirect"
        ? comdirectBookingIdentity(cells, headers)
        : germanBankBookingIdentity(cells, headers, amount);
    const resolved = resolveBankBookingDisplay({
      ...identity,
      invertCardHolderSlip: true,
    });
    const hashDescription = buildGermanBankHashDescription(cells, headers);
    return {
      tx: {
        id: makeId(),
        date: dbFormat
          ? padGermanDate(cells[dateIdx] ?? "")
          : (cells[dateIdx] ?? ""),
        description: resolved.payee,
        hashDescription,
        amount: Math.abs(amount),
        currency: "EUR",
        flow: amount < 0 ? "expense" : "income",
      },
    };
  }

  const dateIdx = indexOfHeader(
    headers,
    "date",
    "buchungstag",
    "datum",
    "completed date",
  );
  const counterpartIdx = indexOfHeader(
    headers,
    "payee",
    "merchant",
    "description",
    "name",
  );
  const purposeIdx = indexOfHeader(
    headers,
    "note",
    "verwendungszweck",
    "payment reference",
    "memo",
  );
  const amountIdx = indexOfHeader(headers, "amount", "betrag", "value");
  const categoryIdx = indexOfHeader(headers, "category");
  const amount = parseBankCsvAmount(cells[amountIdx] ?? "", "decimal");
  if (amount == null)
    return { tx: null, error: `Line ${lineNo}: invalid amount` };
  const counterpart = cellAt(cells, counterpartIdx);
  const purpose = cellAt(cells, purposeIdx);
  const fallback =
    cellAt(cells, categoryIdx) || (cells[1] ?? "").trim() || "Transaction";
  const resolved = resolveBankBookingDisplay({
    counterpart,
    purpose,
    invertCardHolderSlip: true,
  });
  const description = counterpart || purpose ? resolved.payee : fallback;
  return {
    tx: {
      id: makeId(),
      date: cells[dateIdx] ?? cells[0] ?? "",
      description,
      hashDescription: counterpart || description,
      amount: Math.abs(amount),
      currency: "EUR",
      flow: amount < 0 ? "expense" : "income",
    },
  };
}

/** Same reading as the review step: `DD.MM.YYYY` or a leading ISO day. */
function readBankDate(date: string): string | null {
  return (
    parseGermanDateInput(date.trim()) ??
    date.match(/^\s*(\d{4}-\d{2}-\d{2})/)?.[1] ??
    null
  );
}

function isReadableBankDate(date: string): boolean {
  return readBankDate(date) !== null;
}

function lastBankDate(rows: readonly { date: string }[]): string | null {
  return rows.reduce<string | null>((last, row) => {
    const day = readBankDate(row.date);
    return day && (!last || day > last) ? day : last;
  }, null);
}

function unreadableBankCsv(
  issue: BankCsvIssue,
  errors: string[],
  delimiter: ParseBankCsvResult["delimiter"] = ",",
  format: BankCsvFormat = "generic",
): ParseBankCsvResult {
  return { format, transactions: [], errors, delimiter, issue };
}

export function parseBankCsv(text: string): ParseBankCsvResult {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) {
    return unreadableBankCsv({ code: "empty", columns: [] }, ["File is empty"]);
  }

  // Files without a known date column keep the first line as column names.
  const table = findBookingTable(lines);
  const headerIndex = table?.index ?? 0;
  const delimiter = table?.delimiter ?? detectDelimiter(lines[0]);
  const rawHeader = parseCsvLine(lines[headerIndex] ?? "", delimiter);
  const headerCells = rawHeader.map(normalizeHeader);
  let format = detectBankFormat(headerCells);
  const preamble = isDeutscheBankPostbankFormat(format)
    ? readDeutscheBankPreamble(lines.slice(0, headerIndex), delimiter)
    : null;
  if (preamble?.postbank) format = "postbank";
  let footerBalance: BankCsvPrintedBalance | null = null;
  const transactions: ParsedBankTransaction[] = [];
  const errors: string[] = [];
  const dataRows: string[][] = [];
  let rowsSeen = 0;
  let unreadRowCount = 0;
  let pendingRowCount = 0;
  let otherListRowCount = 0;
  let inOtherList = false;

  for (let i = headerIndex + 1; i < lines.length; i++) {
    const cells = parseCsvLine(lines[i], delimiter);
    if (cells.every((c) => !c)) continue;
    if (table && isBookingTableHeader(cells)) {
      inOtherList = true;
      continue;
    }
    const dated = cells.some((cell) =>
      isReadableBankDate(expandBankCsvYear(cell)),
    );
    if (inOtherList) {
      if (dated) otherListRowCount += 1;
      continue;
    }
    if (preamble && normalizeHeader(cells[0] ?? "") === "kontostand") {
      footerBalance = readDeutscheBankFooterBalance(cells, readBankDate);
      continue;
    }
    if (isPendingBankCsvRow(cells, headerCells, cells[0] ?? "")) {
      pendingRowCount += 1;
      continue;
    }
    dataRows.push(cells);
    const { tx, error } = rowToTransaction(cells, format, headerCells, i + 1);
    if (dated || tx) rowsSeen += 1;
    if (error) {
      errors.push(error);
      if (dated) unreadRowCount += 1;
    }
    if (tx && tx.amount > 0) {
      transactions.push({ ...tx, date: expandBankCsvYear(tx.date) });
    }
  }

  if (!transactions.some((tx) => isReadableBankDate(tx.date))) {
    const columns = reportableColumns(rawHeader);
    const issue: BankCsvIssue = !table
      ? describeMissingTable(lines)
      : rowsSeen === 0
        ? { code: "no_rows", columns }
        : transactions.length > 0
          ? { code: "no_date", columns }
          : { code: "no_amount_values", columns };
    return {
      ...unreadableBankCsv(issue, errors, delimiter, format),
      ...(pendingRowCount > 0 ? { pendingRowCount } : {}),
    };
  }

  const identity = preamble
    ? { iban: preamble.iban, accountName: preamble.accountName }
    : extractCsvOwnAccountIdentity(headerCells, dataRows);
  const statement = csvStatementFromIdentity(format, identity);
  const printedBalance =
    footerBalance ??
    readBankCsvPrintedBalance(
      lines.slice(0, headerIndex),
      delimiter,
      lastBankDate(transactions),
    );

  return {
    format,
    transactions: assignBankCsvFileOccurrences(transactions),
    errors,
    delimiter,
    statement,
    ...(printedBalance ? { printedBalance } : {}),
    ...(unreadRowCount > 0 ? { unreadRowCount } : {}),
    ...(pendingRowCount > 0 ? { pendingRowCount } : {}),
    ...(otherListRowCount > 0 ? { otherListRowCount } : {}),
  };
}

export {
  applyTxDateRangeToStatement,
  camtStatementContainers,
  countCamtStatementContainers,
  extractCamtAccountName,
  extractCamtInstitutionName,
  extractCamtStatementMeta,
  mergeCamtStatementChunks,
  orderCamtStatementChunks,
  parseCamt,
  parseCamtZip,
  uniqueBankStatementIdentity,
} from "@/lib/captain/ai/bank-camt-parsers-shared";

export async function parseBankFile(file: File): Promise<ParseBankCsvResult> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".zip")) {
    const buf = await file.arrayBuffer();
    return parseCamtZip(new Uint8Array(buf));
  }
  if (name.endsWith(".xml") || name.endsWith(".camt")) {
    const text = decodeImportedFileBuffer(await file.arrayBuffer());
    return parseCamt(text);
  }
  const text = decodeImportedFileBuffer(await file.arrayBuffer());
  return parseBankCsv(text);
}
