/** Shared IBKR skip buckets + `ibkr:` identity. Used by CSV and Flex connect. */

export type IbkrSkipReason = "options" | "futures" | "shorts" | "unmapped";

export type IbkrSkipCounts = Record<IbkrSkipReason, number>;

export function emptyIbkrSkipCounts(): IbkrSkipCounts {
  return { options: 0, futures: 0, shorts: 0, unmapped: 0 };
}

export const IBKR_EXTERNAL_REF_PREFIX = "ibkr:";

export function isIbkrImportExternalRef(
  value: string | null | undefined,
): boolean {
  const raw = value?.trim() ?? "";
  return raw.startsWith(IBKR_EXTERNAL_REF_PREFIX);
}

const PERSIST_ASSETS = new Set(["STK", "FUND", "BOND", "ETF"]);
const OPTIONS_ASSETS = new Set(["OPT", "FOP", "WAR", "IOPT", "BAG"]);
const FUTURES_ASSETS = new Set(["FUT"]);

export function normalizeIbkrAssetCategory(
  raw: string | null | undefined,
): string {
  return (raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

export function classifyIbkrAssetCategory(
  raw: string | null | undefined,
): IbkrSkipReason | null {
  const cat = normalizeIbkrAssetCategory(raw);
  if (!cat) return "unmapped";
  if (PERSIST_ASSETS.has(cat)) return null;
  if (OPTIONS_ASSETS.has(cat)) return "options";
  if (FUTURES_ASSETS.has(cat)) return "futures";
  return "unmapped";
}

export function isIbkrPersistableAsset(
  raw: string | null | undefined,
): boolean {
  return classifyIbkrAssetCategory(raw) == null;
}

export function normalizeIbkrAccountId(raw: string | null | undefined): string {
  return (raw ?? "").trim().toUpperCase();
}

export function isIbkrPaperAccountId(raw: string | null | undefined): boolean {
  const id = normalizeIbkrAccountId(raw);
  return id.startsWith("DU");
}

export function isIbkrLiveAccountId(raw: string | null | undefined): boolean {
  const id = normalizeIbkrAccountId(raw);
  return /^U\d+$/.test(id);
}

export function ibkrAccountLast4(raw: string | null | undefined): string {
  const id = normalizeIbkrAccountId(raw);
  return id.slice(-4);
}

export function normalizeIbkrBuySell(raw: string | null | undefined): string {
  const v = (raw ?? "").trim().toUpperCase();
  if (v === "B" || v.startsWith("BUY")) return "BUY";
  if (v === "S" || v.startsWith("SELL")) return "SELL";
  return v;
}

export function normalizeIbkrOpenClose(raw: string | null | undefined): string {
  const v = (raw ?? "").trim().toUpperCase();
  if (v === "O" || v.startsWith("OPEN")) return "O";
  if (v === "C" || v.startsWith("CLOSE")) return "C";
  return v;
}

function ibkrOpenCloseTokens(raw: string | null | undefined): string[] {
  return (raw ?? "")
    .trim()
    .toUpperCase()
    .split(/[;/,+\s]+/)
    .map((token) => normalizeIbkrOpenClose(token))
    .filter((token) => token === "O" || token === "C");
}

/** Opening short on the long book — skip (I6). Flex quantity is signed; do not use the sign. */
export function isIbkrOpeningShort(input: {
  buySell?: string | null;
  quantity?: number | null;
  openClose?: string | null;
}): boolean {
  const side = normalizeIbkrBuySell(input.buySell);
  const tokens = ibkrOpenCloseTokens(input.openClose);
  return tokens.includes("O") && !tokens.includes("C") && side === "SELL";
}

/** Covering a skipped short — skip (I6). */
export function isIbkrCoveringBuy(input: {
  buySell?: string | null;
  quantity?: number | null;
  openClose?: string | null;
}): boolean {
  const side = normalizeIbkrBuySell(input.buySell);
  const tokens = ibkrOpenCloseTokens(input.openClose);
  return tokens.includes("C") && !tokens.includes("O") && side === "BUY";
}

/** Opening short, covering buy, or C;O flip — never persist on the long book. */
export function isIbkrSkippedShort(input: {
  buySell?: string | null;
  quantity?: number | null;
  openClose?: string | null;
}): boolean {
  const tokens = ibkrOpenCloseTokens(input.openClose);
  if (tokens.includes("O") && tokens.includes("C")) return true;
  return isIbkrOpeningShort(input) || isIbkrCoveringBuy(input);
}

export function ibkrImportIdentity(input: {
  accountId: string;
  ibExecId?: string | null;
  tradeId?: string | null;
  transactionId?: string | null;
}): string | null {
  const accountId = normalizeIbkrAccountId(input.accountId);
  if (!accountId) return null;
  const execId = input.ibExecId?.trim();
  if (execId) return `ibkr:${accountId}:exe:${execId}`;
  const tradeId = input.tradeId?.trim();
  if (tradeId) return `ibkr:${accountId}:trd:${tradeId}`;
  const cashId = input.transactionId?.trim();
  if (cashId) return `ibkr:${accountId}:csh:${cashId}`;
  return null;
}

/** YYYYMMDD, ISO, or Flex `YYYYMMDD;HHMMSS`. */
export function parseIbkrFlexDate(
  raw: string | null | undefined,
): string | null {
  const value = (raw ?? "").trim();
  if (!value) return null;
  const compact = value.match(/^(\d{4})(\d{2})(\d{2})(?:[;T ].*)?$/);
  if (compact) {
    const iso = `${compact[1]}-${compact[2]}-${compact[3]}`;
    return Number.isNaN(Date.parse(iso)) ? null : iso;
  }
  const iso = value.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1];
  return null;
}

export function ibkrIsoToCompactDate(iso: string): string {
  return iso.replace(/-/g, "").slice(0, 8);
}

export function addIsoDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function totalIbkrSkipped(skipped: IbkrSkipCounts): number {
  return skipped.options + skipped.futures + skipped.shorts + skipped.unmapped;
}

export function normalizeIbkrDetailToken(
  raw: string | null | undefined,
): string {
  return (raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
}

/** Persist executions only. Missing/empty Flex detail counts as execution. */
export function isIbkrPersistableExecutionDetail(
  raw: string | null | undefined,
): boolean {
  const detail = normalizeIbkrDetailToken(raw);
  if (!detail) return true;
  return (
    detail === "EXECUTION" ||
    detail === "EXECUTIONS" ||
    detail === "TRADE" ||
    detail === "DATA"
  );
}

export function isIbkrSkippedTradeDetail(
  raw: string | null | undefined,
): boolean {
  const detail = normalizeIbkrDetailToken(raw);
  if (!detail) return false;
  return (
    detail === "ORDER" ||
    detail === "ORDERS" ||
    detail === "CLOSEDLOT" ||
    detail === "LOTS" ||
    detail === "LOT" ||
    detail === "SYMBOLSUMMARY" ||
    detail === "ASSETCLASS" ||
    detail === "WASHSALE"
  );
}

/** Open Positions qty: Summary only. Empty = summary. Lots are not a second book. */
export function isIbkrPersistableOpenPositionDetail(
  raw: string | null | undefined,
): boolean {
  const detail = normalizeIbkrDetailToken(raw);
  if (!detail) return true;
  if (detail.includes("LOT")) return false;
  return (
    detail === "SUMMARY" ||
    detail === "OPENPOSITION" ||
    detail === "OPENPOSITIONS"
  );
}

const IBKR_CASH_REPORT_SKIP_CCY = new Set(["BASE", "BAS", "TOTAL", "ALL"]);

export function isIbkrCashReportCurrency(
  raw: string | null | undefined,
): boolean {
  const currency = (raw ?? "").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) return false;
  return !IBKR_CASH_REPORT_SKIP_CCY.has(currency);
}
