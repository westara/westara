/** Client-safe CAMT.052 / CAMT.053 (ISO 20022) statement parse.
 * XML or ZIP of XML from SEPA banks (Sparkasse, VR/Volksbank, …).
 */

import { unzipSync } from "fflate";
import type {
  BankCsvFormat,
  BankStatementMeta,
  ParseBankCsvResult,
  ParsedBankTransaction,
} from "@/lib/captain/ai/bank-csv-parsers";
import {
  assignBankCsvFileOccurrences,
  type BankCsvRefSource,
  generateImportHash,
  normalizeBankCsvImportRef,
} from "@/lib/captain/ai/bank-csv-types-shared";
import {
  isGenericBookingType,
  resolveBankBookingDisplay,
} from "@/lib/captain/budget/bank-booking-identity-shared";
import { decodeXmlEntities } from "@/lib/captain/core/european-letters-shared";
import { decodeImportedText } from "@/lib/captain/import/import-text-encoding-shared";

function parseGenericAmount(raw: string): number | null {
  const trimmed = raw.replace(/"/g, "").trim();
  if (!trimmed) return null;
  const negative = trimmed.startsWith("-");
  const normalized =
    trimmed.includes(",") && !trimmed.includes(".")
      ? trimmed.replace(/\./g, "").replace(",", ".")
      : trimmed.replace(/,/g, "");
  const value = Number(normalized.replace(/[^\d.-]/g, ""));
  if (!Number.isFinite(value)) return null;
  return negative && value > 0 ? -value : value;
}

/**
 * Extract first element body by local name.
 * Tag name must end at whitespace or `>` so `Cd` does not match `CdOrPrtry`.
 */
function extractFirstTag(block: string, tag: string): string | null {
  const re = new RegExp(
    `<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}\\s*>`,
    "i",
  );
  const m = re.exec(block);
  return m ? m[1].trim() : null;
}

function cleanCamtText(raw: string | null | undefined): string | null {
  const cleaned = decodeXmlEntities(raw ?? "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}

function extractCamtTagParts(block: string, tag: string): string[] {
  const parts: string[] = [];
  const re = new RegExp(
    `<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}\\s*>`,
    "gi",
  );
  let match = re.exec(block);
  while (match) {
    const part = cleanCamtText(match[1]);
    if (part) parts.push(part);
    match = re.exec(block);
  }
  return parts;
}

/** Unstructured remittance, then AddtlRmtInf. Hash still uses first Ustrd only. */
function extractCamtRemittance(block: string): string | null {
  const ustrd = extractCamtTagParts(block, "Ustrd");
  if (ustrd.length > 0) return ustrd.join(" ").replace(/\s+/g, " ").trim();
  const extra = extractCamtTagParts(block, "AddtlRmtInf");
  if (extra.length === 0) return null;
  return extra.join(" ").replace(/\s+/g, " ").trim();
}

function looksLikeCamtBookingNoise(label: string | null): boolean {
  if (!label) return true;
  if (isGenericBookingType(label)) return true;
  return /^(kartendetail|kartenumsatz|pos|girocard)$/i.test(label);
}

/** Party name inside Cdtr/Dbtr (and ultimate parties). Nested Pty/Nm is fine. */
function extractCamtPartyName(block: string, partyTag: string): string | null {
  const party = extractFirstTag(block, partyTag);
  if (!party) return null;
  const nm = extractFirstTag(party, "Nm");
  if (!nm) return null;
  return cleanCamtName(nm);
}

/**
 * Counterparty only — never the first <Nm> in the entry (often the captain).
 * Debit: creditor / ultimate creditor. Credit: debtor / ultimate debtor.
 */
function extractCamtCounterpartName(
  block: string,
  isDebit: boolean,
): string | null {
  if (isDebit) {
    return (
      extractCamtPartyName(block, "UltmtCdtr") ??
      extractCamtPartyName(block, "Cdtr")
    );
  }
  return (
    extractCamtPartyName(block, "UltmtDbtr") ??
    extractCamtPartyName(block, "Dbtr")
  );
}

function extractAmountAndCcy(block: string): {
  amount: number | null;
  ccy: string;
} {
  // <Amt Ccy="EUR">12.34</Amt> or <Amt>12.34</Amt>
  const amtRe = /<Amt([^>]*)>([\d.,]+)<\/Amt>/i;
  const m = amtRe.exec(block);
  if (!m) return { amount: null, ccy: "EUR" };
  const attrs = m[1] || "";
  const ccyM = /Ccy="([^"]+)"/i.exec(attrs);
  const ccy = ccyM ? ccyM[1].toUpperCase() : "EUR";
  const raw = m[2];
  const amt = parseGenericAmount(raw);
  return { amount: amt, ccy };
}

/** ISO date or date-time → YYYY-MM-DD when possible. */
function camtDateOnly(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
  return iso ? iso[1] : trimmed.slice(0, 10);
}

/**
 * Count top-level statement/report containers in a CAMT document.
 * Multiple Stmt/Rpt blocks mean multi-account / multi-period envelopes.
 */
export function countCamtStatementContainers(xml: string): number {
  const matches = xml.match(/<(?:Stmt|Rpt)(?:\s|>)/gi);
  return matches?.length ?? 0;
}

/** Stmt / Rpt blocks — used to decide unique IBAN / name across a file. */
export function camtStatementContainers(xml: string): string[] {
  const blocks: string[] = [];
  const re = /<(Stmt|Rpt)(?:\s[^>]*)?>([\s\S]*?)<\/\1\s*>/gi;
  let match = re.exec(xml);
  while (match) {
    blocks.push(match[0]);
    match = re.exec(xml);
  }
  return blocks;
}

/**
 * When every statement shares one IBAN or one account name, keep that identity.
 * Mixed files return nulls — never guess among accounts.
 */
export function uniqueBankStatementIdentity(
  statements: readonly Pick<BankStatementMeta, "iban" | "accountName">[],
): { iban: string | null; accountName: string | null } {
  const ibans = new Set<string>();
  const names = new Set<string>();
  for (const statement of statements) {
    const iban = (statement.iban ?? "").replace(/[\s-]+/g, "").toUpperCase();
    if (iban) ibans.add(iban);
    const name = statement.accountName?.trim() ?? "";
    if (name) names.add(name);
  }
  return {
    iban: ibans.size === 1 ? ([...ibans][0] ?? null) : null,
    accountName: names.size === 1 ? ([...names][0] ?? null) : null,
  };
}

function identityOnlyStatement(identity: {
  iban: string | null;
  accountName: string | null;
}): BankStatementMeta | null {
  if (!identity.iban && !identity.accountName) return null;
  return {
    opening: null,
    closing: null,
    currency: null,
    periodStart: null,
    periodEnd: null,
    iban: identity.iban,
    accountName: identity.accountName,
    institutionName: null,
  };
}

function moneyEq(a: number, b: number): boolean {
  return Math.round(a * 100) === Math.round(b * 100);
}

function isoDateFromBankTx(date: string): string | null {
  const trimmed = date.trim();
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
  if (iso) return iso[1] ?? null;
  const german = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(trimmed);
  if (!german) return null;
  const day = (german[1] ?? "").padStart(2, "0");
  const month = (german[2] ?? "").padStart(2, "0");
  return `${german[3]}-${month}-${day}`;
}

export function applyTxDateRangeToStatement(
  statement: BankStatementMeta | null,
  transactions: readonly { date: string }[],
): BankStatementMeta | null {
  if (!statement) return null;
  if (statement.periodStart && statement.periodEnd) return statement;
  const dates = transactions
    .map((tx) => isoDateFromBankTx(tx.date))
    .filter((d): d is string => d != null)
    .sort();
  if (dates.length === 0) return statement;
  return {
    ...statement,
    periodStart: statement.periodStart ?? dates[0] ?? null,
    periodEnd: statement.periodEnd ?? dates[dates.length - 1] ?? null,
  };
}

/** Order chunked CAMT reports: period first, else opening/closing chain. */
export function orderCamtStatementChunks(
  statements: readonly BankStatementMeta[],
): BankStatementMeta[] {
  const remaining = [...statements];
  const ordered: BankStatementMeta[] = [];
  while (remaining.length > 0) {
    let idx = 0;
    if (ordered.length === 0) {
      const dated = remaining
        .map((statement, i) => ({ statement, i }))
        .filter((row) => row.statement.periodStart);
      if (dated.length > 0) {
        dated.sort((a, b) =>
          (a.statement.periodStart ?? "").localeCompare(
            b.statement.periodStart ?? "",
          ),
        );
        idx = dated[0]?.i ?? 0;
      } else {
        const start = remaining.findIndex(
          (statement) =>
            statement.opening == null ||
            !remaining.some(
              (other) =>
                other !== statement &&
                other.closing != null &&
                moneyEq(other.closing, statement.opening ?? Number.NaN),
            ),
        );
        idx = start >= 0 ? start : 0;
      }
    } else {
      const prev = ordered[ordered.length - 1];
      const next = remaining.findIndex(
        (statement) =>
          prev?.closing != null &&
          statement.opening != null &&
          moneyEq(prev.closing, statement.opening),
      );
      idx = next >= 0 ? next : 0;
    }
    const picked = remaining.splice(idx, 1)[0];
    if (picked) ordered.push(picked);
  }
  return ordered;
}

/**
 * Same IBAN across several CAMT reports (bank 150-entry chunks) is one account.
 * Mixed IBANs stay multi-account — never guess.
 */
export function mergeCamtStatementChunks(
  statements: readonly BankStatementMeta[],
): { multiAccount: boolean; statement: BankStatementMeta | null } {
  if (statements.length === 0) {
    return { multiAccount: false, statement: null };
  }
  if (statements.length === 1) {
    return { multiAccount: false, statement: statements[0] ?? null };
  }

  const identity = uniqueBankStatementIdentity(statements);
  const ibans = new Set(
    statements
      .map((s) => (s.iban ?? "").replace(/[\s-]+/g, "").toUpperCase())
      .filter(Boolean),
  );
  if (ibans.size !== 1) {
    return {
      multiAccount: true,
      statement: identityOnlyStatement(identity),
    };
  }

  const ordered = orderCamtStatementChunks(statements);
  const first = ordered[0];
  const last = ordered[ordered.length - 1];
  if (!first || !last) {
    return { multiAccount: false, statement: identityOnlyStatement(identity) };
  }
  const currencies = [
    ...new Set(
      ordered
        .map((s) => s.currency?.trim().toUpperCase() ?? "")
        .filter(Boolean),
    ),
  ];
  return {
    multiAccount: false,
    statement: {
      opening: first.opening,
      closing: last.closing,
      currency:
        currencies.length === 1 ? (currencies[0] ?? null) : first.currency,
      periodStart: first.periodStart,
      periodEnd: last.periodEnd,
      iban: identity.iban ?? first.iban,
      accountName: identity.accountName ?? first.accountName,
      institutionName: first.institutionName,
    },
  };
}

/**
 * Signed balance from a CAMT Bal block (CRDT positive, DBIT negative).
 */
function signedCamtBalance(block: string): {
  amount: number | null;
  ccy: string;
} {
  const { amount, ccy } = extractAmountAndCcy(block);
  if (amount == null) return { amount: null, ccy };
  const ind = (extractFirstTag(block, "CdtDbtInd") || "CRDT").toUpperCase();
  const abs = Math.abs(amount);
  return { amount: ind === "DBIT" ? -abs : abs, ccy };
}

/**
 * First statement-level Acct block (before entries) — not counterparty accounts in Ntry.
 */
function extractCamtStatementAcctBlock(xml: string): string | null {
  // Scope to first Stmt / Rpt / Ntfctn, stop at first Ntry when present
  const container =
    /<(?:Stmt|Rpt|Ntfctn)(?:\s[^>]*)?>([\s\S]*?)(?:<Ntry[\s>]|<\/(?:Stmt|Rpt|Ntfctn)\s*>)/i.exec(
      xml,
    )?.[1] ??
    /<(?:Stmt|Rpt|Ntfctn)(?:\s[^>]*)?>([\s\S]*)/i.exec(xml)?.[1] ??
    null;
  if (!container) {
    // Fallback: first Acct in document (thin fixtures)
    return extractFirstTag(xml, "Acct");
  }
  return extractFirstTag(container, "Acct");
}

function cleanCamtName(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = decodeXmlEntities(
    raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, "$1").replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140);
  return cleaned.length > 0 ? cleaned : null;
}

/**
 * Account display name from CAMT Acct:
 * 1. Acct/Nm (bank product / nickname — preferred)
 * 2. Acct/Ownr/…/Nm (legal account holder)
 * Never uses FinInstnId/Nm (servicer bank name alone).
 */
export function extractCamtAccountName(xml: string): string | null {
  const acct = extractCamtStatementAcctBlock(xml);
  if (!acct) return null;

  // Strip Ownr / Svcr so the first Acct-level Nm is not a bank or party name
  const acctCore = acct
    .replace(/<Ownr(?:\s[^>]*)?>[\s\S]*?<\/Ownr\s*>/gi, "")
    .replace(/<Svcr(?:\s[^>]*)?>[\s\S]*?<\/Svcr\s*>/gi, "");
  const acctNm = cleanCamtName(extractFirstTag(acctCore, "Nm"));
  if (acctNm) return acctNm;

  const ownr = extractFirstTag(acct, "Ownr");
  if (ownr) {
    // Ownr may wrap Pty/Nm (v08+) or bare Nm
    const ownrNm = cleanCamtName(extractFirstTag(ownr, "Nm"));
    if (ownrNm) return ownrNm;
  }
  return null;
}

/** Bank name from Acct/Svcr — never the holder. */
export function extractCamtInstitutionName(xml: string): string | null {
  const acct = extractCamtStatementAcctBlock(xml);
  if (!acct) return null;
  const svcr = extractFirstTag(acct, "Svcr");
  if (!svcr) return null;
  return cleanCamtName(extractFirstTag(svcr, "Nm"));
}

/**
 * Extract statement envelope: OPBD/PRCD opening, CLBD closing, FrToDt, IBAN, account name.
 * Prefers booked balances (OPBD over PRCD; CLBD over CLAV).
 */
export function extractCamtStatementMeta(xml: string): BankStatementMeta {
  let opening: number | null = null;
  let openingSource: "OPBD" | "PRCD" | null = null;
  let closing: number | null = null;
  let closingSource: "CLBD" | "CLAV" | null = null;
  let currency: string | null = null;

  const balRe = /<Bal(?:\s[^>]*)?>([\s\S]*?)<\/Bal>/gi;
  let m: RegExpExecArray | null = balRe.exec(xml);
  while (m !== null) {
    const block = m[1];
    m = balRe.exec(xml);

    const tpBlock = extractFirstTag(block, "Tp") ?? "";
    const code = (
      extractFirstTag(tpBlock, "Cd") ||
      extractFirstTag(tpBlock, "Prtry") ||
      ""
    )
      .trim()
      .toUpperCase();

    const { amount, ccy } = signedCamtBalance(block);
    if (amount == null) continue;
    if (ccy) currency = ccy.toUpperCase();

    if (code === "OPBD") {
      opening = amount;
      openingSource = "OPBD";
    } else if (code === "PRCD" && openingSource !== "OPBD") {
      opening = amount;
      openingSource = "PRCD";
    } else if (code === "CLBD") {
      closing = amount;
      closingSource = "CLBD";
    } else if (code === "CLAV" && closingSource !== "CLBD") {
      closing = amount;
      closingSource = "CLAV";
    }
  }

  // FrToDt — FrDtTm/ToDtTm or FrDt/ToDt
  const frTo = extractFirstTag(xml, "FrToDt") ?? "";
  const periodStart = camtDateOnly(
    extractFirstTag(frTo, "FrDtTm") || extractFirstTag(frTo, "FrDt") || null,
  );
  const periodEnd = camtDateOnly(
    extractFirstTag(frTo, "ToDtTm") || extractFirstTag(frTo, "ToDt") || null,
  );

  const acctBlock = extractCamtStatementAcctBlock(xml);
  const ibanRaw = acctBlock
    ? extractFirstTag(acctBlock, "IBAN")
    : extractFirstTag(xml, "IBAN");
  const iban = ibanRaw
    ? ibanRaw.replace(/\s+/g, "").toUpperCase().slice(0, 34)
    : null;

  const accountName = extractCamtAccountName(xml);
  const institutionName = extractCamtInstitutionName(xml);

  return {
    opening,
    closing,
    currency,
    periodStart,
    periodEnd,
    iban,
    accountName,
    institutionName,
  };
}

function camtWithoutTxDetails(block: string): string {
  return block.replace(/<NtryDtls\b[^>]*>[\s\S]*?<\/NtryDtls>/gi, "");
}

/**
 * Ntry AcctSvcrRef, else TxDtls AcctSvcrRef.
 * NtryRef is statement-local, so it is scoped like EndToEndId (date + amount).
 * EndToEndId / TxId only when nothing better exists and the value is not a placeholder.
 */
function extractCamtBankRef(
  block: string,
): { ref: string; refSource: BankCsvRefSource } | null {
  const entry = camtWithoutTxDetails(block);
  const servicer =
    normalizeBankCsvImportRef(extractFirstTag(entry, "AcctSvcrRef")) ??
    normalizeBankCsvImportRef(extractFirstTag(block, "AcctSvcrRef"));
  if (servicer) return { ref: servicer, refSource: "servicer" };
  const ntry =
    normalizeBankCsvImportRef(extractFirstTag(entry, "NtryRef")) ??
    normalizeBankCsvImportRef(extractFirstTag(block, "NtryRef"));
  if (ntry) return { ref: ntry, refSource: "ntry" };
  const e2e =
    normalizeBankCsvImportRef(extractFirstTag(block, "EndToEndId")) ??
    normalizeBankCsvImportRef(extractFirstTag(block, "TxId"));
  if (e2e) return { ref: e2e, refSource: "e2e" };
  return null;
}

function extractCamtTransactions(xml: string): ParsedBankTransaction[] {
  const txs: ParsedBankTransaction[] = [];
  // Capture full Ntry blocks (supports camt.052 and .053)
  const ntryRe = /<Ntry[^>]*>([\s\S]*?)<\/Ntry>/gi;
  let idx = 0;
  let m: RegExpExecArray | null = ntryRe.exec(xml);

  while (m !== null) {
    idx += 1;
    const block = m[1];
    m = ntryRe.exec(xml);

    const { amount: rawAmt, ccy } = extractAmountAndCcy(block);
    if (rawAmt == null || rawAmt === 0) continue;

    const ind = (extractFirstTag(block, "CdtDbtInd") || "").toUpperCase();
    const isDebit = ind === "DBIT" || (!ind && rawAmt < 0);
    const flow: "expense" | "income" = isDebit ? "expense" : "income";

    // Prefer booking date, fallback to value date (booking is safer for integrity)
    let date =
      extractFirstTag(block, "BookgDt")?.match(/<Dt>([^<]+)<\/Dt>/i)?.[1] ??
      extractFirstTag(block, "ValDt")?.match(/<Dt>([^<]+)<\/Dt>/i)?.[1] ??
      "";
    date = date.trim();

    const remittanceFirst = cleanCamtText(extractFirstTag(block, "Ustrd"));
    const remittance = extractCamtRemittance(block);
    const addtlNtry = cleanCamtText(extractFirstTag(block, "AddtlNtryInf"));
    const addtlTx = cleanCamtText(extractFirstTag(block, "AddtlTxInf"));
    const firstNm = cleanCamtText(/<Nm>([^<]+)<\/Nm>/i.exec(block)?.[1]);
    const party = extractCamtCounterpartName(block, isDebit);
    const counterpart =
      party ??
      (!looksLikeCamtBookingNoise(addtlTx) && remittance ? addtlTx : null);
    const purpose = remittance ?? (party ? null : addtlTx);
    const bkTxCd = extractFirstTag(block, "BkTxCd");
    const subFmlyCd = bkTxCd
      ? (cleanCamtText(extractFirstTag(bkTxCd, "SubFmlyCd"))?.toUpperCase() ??
        null)
      : null;
    const resolved = resolveBankBookingDisplay({
      counterpart,
      purpose,
      bookingType: addtlNtry ?? (counterpart === addtlTx ? null : addtlTx),
      bankTxCode: subFmlyCd,
    });
    // Pre-split persist key — first Ustrd only so joining remittance does not duplicate.
    const hashDescription = (
      remittanceFirst ??
      addtlNtry ??
      addtlTx ??
      firstNm ??
      party ??
      (isDebit ? "Bank expense" : "Bank income")
    ).slice(0, 240);

    const desc = resolved.payee || hashDescription;

    // Skip zero or invalid after abs
    const amt = Math.abs(rawAmt);
    if (amt <= 0) continue;

    const camtTxData = {
      date,
      amount: amt,
      description: hashDescription,
      flow,
    };
    const base = generateImportHash(camtTxData)
      .replace(/^bankcsv:/, "")
      .slice(0, 16);
    const bankRef = extractCamtBankRef(block);
    txs.push({
      id: `bankcsv:${base}-${idx}`,
      date,
      description: desc,
      hashDescription,
      amount: amt,
      currency: ccy || "EUR",
      flow,
      ...(bankRef ? { ref: bankRef.ref, refSource: bankRef.refSource } : {}),
    });
  }

  return txs;
}

export function parseCamt(text: string): ParseBankCsvResult {
  const cleaned = text.replace(/^\uFEFF/, "").trim();
  if (!cleaned) {
    return {
      format: "camt052",
      transactions: [],
      errors: ["Empty CAMT file"],
      delimiter: ",",
      statement: null,
      multiStatement: false,
      issue: { code: "empty", columns: [] },
    };
  }

  const format: BankCsvFormat = cleaned.includes("camt.053.001")
    ? "camt053"
    : cleaned.includes("camt.052.001")
      ? "camt052"
      : cleaned.includes("camt.053")
        ? "camt053"
        : "camt052";

  let transactions: ParsedBankTransaction[] = [];
  const errors: string[] = [];
  let corrupted = false;
  let statement: BankStatementMeta | null = null;
  let multiStatement = false;

  try {
    const containers = camtStatementContainers(cleaned);
    if (containers.length > 1) {
      const merged = mergeCamtStatementChunks(
        containers.map((block) => extractCamtStatementMeta(block)),
      );
      multiStatement = merged.multiAccount;
      statement = merged.statement;
    } else {
      statement = extractCamtStatementMeta(cleaned);
      multiStatement = false;
    }
    // Drop empty meta so callers treat as "no balances"
    if (
      statement &&
      statement.opening == null &&
      statement.closing == null &&
      !statement.periodStart &&
      !statement.periodEnd &&
      !statement.iban &&
      !statement.accountName
    ) {
      statement = null;
    }
    transactions = assignBankCsvFileOccurrences(
      extractCamtTransactions(cleaned),
    );
    statement = applyTxDateRangeToStatement(statement, transactions);
  } catch (e) {
    corrupted = true;
    errors.push(`CAMT parse error: ${(e as Error).message}`);
  }

  if (transactions.length === 0 && errors.length === 0) {
    errors.push("No booked transactions found in CAMT document");
  }

  return {
    format,
    transactions,
    errors,
    delimiter: ",",
    statement,
    multiStatement,
    ...(transactions.length === 0
      ? { issue: { code: corrupted ? "corrupted" : "no_rows", columns: [] } }
      : {}),
  };
}

export function parseCamtZip(data: Uint8Array): ParseBankCsvResult {
  try {
    const unzipped = unzipSync(data);
    const transactions: ParsedBankTransaction[] = [];
    const errors: string[] = [];
    let format: BankCsvFormat = "camt052";
    const statements: BankStatementMeta[] = [];
    let multiStatement = false;
    let issue: ParseBankCsvResult["issue"];

    for (const [fname, bytes] of Object.entries(unzipped)) {
      if (!/\.xml$/i.test(fname)) continue;
      const xml = decodeImportedText(bytes);
      if (xml.includes("camt.053")) format = "camt053";
      const res = parseCamt(xml);
      if (res.format === "camt053") format = "camt053";
      transactions.push(...res.transactions);
      if (res.multiStatement) multiStatement = true;
      if (res.statement) statements.push(res.statement);
      issue ??= res.issue;
      if (res.errors.length) {
        errors.push(...res.errors.map((e) => `${fname}: ${e}`));
      }
    }

    if (transactions.length === 0 && errors.length === 0) {
      errors.push("ZIP contained no parsable CAMT transaction entries");
    }

    const mixedInFile = multiStatement;
    const merged = mixedInFile
      ? {
          multiAccount: true,
          statement: identityOnlyStatement(
            uniqueBankStatementIdentity(statements),
          ),
        }
      : mergeCamtStatementChunks(statements);

    return {
      format,
      transactions,
      errors,
      delimiter: ",",
      statement: applyTxDateRangeToStatement(merged.statement, transactions),
      multiStatement: merged.multiAccount,
      ...(transactions.length === 0
        ? { issue: issue ?? { code: "no_table", columns: [] } }
        : {}),
    };
  } catch (e) {
    return {
      format: "camt052",
      transactions: [],
      errors: [`Failed to unzip CAMT archive: ${(e as Error).message}`],
      delimiter: ",",
      statement: null,
      multiStatement: false,
      issue: { code: "corrupted", columns: [] },
    };
  }
}
