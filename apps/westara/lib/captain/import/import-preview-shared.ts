/** Client-safe import preview helpers — no database imports. */

import type {
  ImportIssueSeverity,
  ImportPreview,
  ImportPreviewSummary,
  ImportSheetInfo,
  ImportSheetKey,
  ImportSheetStatus,
  ImportValidationError,
} from "@/lib/captain/core/types";
import type { ImportGateReason } from "@/lib/captain/import/import-copy-loader";
import {
  type ImportInstrumentMapProposal,
  type TransactionInstrumentMapping,
  transactionInstrumentMappingGate,
} from "@/lib/captain/import/import-instrument-map-shared";
import {
  countsFromManifest,
  filterRowManifest,
  importableRowCount,
  summarizeRowManifest,
} from "@/lib/captain/import/import-row-manifest-shared";
import {
  resolveSheetKeyFromTab,
  SHEET_SPECS,
} from "@/lib/captain/import/import-sheet-specs-shared";
import {
  type ImportAccountOption,
  type TransactionAccountMapping,
  transactionAccountMappingGate,
} from "@/lib/captain/import/import-transaction-accounts-shared";

export { resolveSheetKeyFromTab, SHEET_SPECS };

export type ImportWizardStep =
  | "choose"
  | "inspect"
  | "confirm"
  | "importing"
  | "complete";

export const IMPORT_WIZARD_STEP_IDS = [
  "choose",
  "inspect",
  "confirm",
  "importing",
  "complete",
] as const satisfies readonly ImportWizardStep[];

export const IMPORT_ACCEPT_EXTENSIONS = ".csv,.json";

/** @deprecated Use `import.notices.formatLabel` via useImportCopy(). */
export const IMPORT_FORMAT_LABEL_KEY = "notices.formatLabel";

/** @deprecated Use `import.notices.csvHint` via useImportCopy(). */
export const IMPORT_CSV_HINT_KEY = "notices.csvHint";

type ImportSheetCounts = Pick<
  ImportPreview,
  | "accounts"
  | "holdings"
  | "transactions"
  | "closedPositions"
  | "dividends"
  | "budgetEntries"
  | "aumSnapshots"
  | "momentumSignals"
>;

/** Tabs imported by default — fleet derives from logbook events. */
export const LOGBOOK_PRIMARY_SHEET_KEYS: ImportSheetKey[] = ["transactions"];

/** Optional workbook tabs — reports, metadata, or legacy spreadsheet data. */
export const LOGBOOK_ADVANCED_SHEET_KEYS: ImportSheetKey[] = [
  "accounts",
  "holdings",
  "closed",
  "dividends",
  "budget",
  "aum",
  "momentum",
];

const WARNING_SHEET_KEYS: Array<{ match: string; key: ImportSheetKey }> = [
  { match: "holdings tab not found", key: "holdings" },
  { match: "transactions tab not found", key: "transactions" },
];

export function isImportSheetKey(value: string): value is ImportSheetKey {
  return SHEET_SPECS.some((spec) => spec.key === value);
}

export function parseAcknowledgeHoldingsSyncInput(
  raw: FormDataEntryValue | null,
): boolean {
  return raw === "true";
}

export function parseSelectedSheetsInput(
  raw: FormDataEntryValue | null,
): ImportSheetKey[] | null {
  if (raw == null || raw === "") return null;
  if (typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return null;
    const keys = parsed.filter(
      (item): item is ImportSheetKey =>
        typeof item === "string" && isImportSheetKey(item),
    );
    return keys.length > 0 ? keys : null;
  } catch {
    return null;
  }
}

export function resolveSheetKeyFromWarning(
  message: string,
): ImportSheetKey | null {
  const normalized = message.trim().toLowerCase();
  for (const hint of WARNING_SHEET_KEYS) {
    if (normalized.includes(hint.match)) return hint.key;
  }
  return null;
}

export function isSheetSelectable(sheet: ImportSheetInfo): boolean {
  return sheet.status !== "missing";
}

/**
 * Content-driven sheet selection (Phase B).
 *
 * - Never select empty or missing tabs
 * - Prefer Activity when it has rows
 * - Include other non-empty tabs found in the file (holdings seeds, budget, …)
 * - Skip Accounts when Activity is selected (accounts link via transaction mapping)
 * - Without Activity, import every non-empty tab (legacy / seed packages)
 *
 * Stable order follows SHEET_SPECS.
 */
export function deriveSelectedSheets(
  sheets: ImportSheetInfo[],
): ImportSheetKey[] {
  const nonEmpty = new Set(
    sheets
      .filter((sheet) => sheet.status === "found" && sheet.rowCount > 0)
      .map((sheet) => sheet.key as ImportSheetKey),
  );
  if (nonEmpty.size === 0) return [];

  const hasTransactions = nonEmpty.has("transactions");
  const ordered = SHEET_SPECS.map((spec) => spec.key as ImportSheetKey).filter(
    (key) => nonEmpty.has(key),
  );

  if (hasTransactions) {
    return ordered.filter((key) => key !== "accounts");
  }
  return ordered;
}

/**
 * @deprecated Prefer `deriveSelectedSheets` — same content-driven rules.
 * Kept for call sites and tests that still use the old name.
 */
export function defaultSelectedSheets(
  sheets: ImportSheetInfo[],
): ImportSheetKey[] {
  return deriveSelectedSheets(sheets);
}

/**
 * Tabs that need the sheet picker. Accounts stay off this list: a depot
 * export names the source account, and confirm links trades without a grid.
 */
const SHEET_REVIEW_KEYS: ImportSheetKey[] = [
  "holdings",
  "closed",
  "dividends",
  "budget",
  "aum",
  "momentum",
];

/**
 * Known activity files skip Review mapping.
 * A column map, a blocking issue, or a real workbook tab still stops there.
 */
export function shouldSkipImportSheetReview(input: {
  needsColumnMapping: boolean;
  sheets: ImportSheetInfo[];
  blockingCount: number;
  scope?: "auto" | "logbook" | "workbook";
}): boolean {
  if (input.scope === "workbook") return false;
  if (input.needsColumnMapping) return false;
  if (input.blockingCount > 0) return false;
  const needsReview = input.sheets.some(
    (sheet) =>
      SHEET_REVIEW_KEYS.includes(sheet.key as ImportSheetKey) &&
      sheet.status === "found" &&
      sheet.rowCount > 0,
  );
  if (needsReview) return false;
  return input.sheets.some(
    (sheet) =>
      sheet.key === "transactions" &&
      sheet.status === "found" &&
      sheet.rowCount > 0,
  );
}

/** Rows already in the logbook, when nothing else on the file will import. */
export function activityAlreadyInLogbookCount(
  preview: Pick<
    ImportPreview,
    | "transactionDuplicates"
    | "rowManifest"
    | "accounts"
    | "holdings"
    | "transactions"
    | "closedPositions"
    | "dividends"
    | "budgetEntries"
    | "aumSnapshots"
    | "momentumSignals"
  >,
): number {
  if (importableRowCount(preview) > 0) return 0;
  return preview.transactionDuplicates?.existing ?? 0;
}

/** True when any advanced tab has real rows (drives advanced UI expand). */
export function hasAdvancedImportContent(sheets: ImportSheetInfo[]): boolean {
  return sheets.some(
    (sheet) =>
      LOGBOOK_ADVANCED_SHEET_KEYS.includes(sheet.key as ImportSheetKey) &&
      sheet.status === "found" &&
      sheet.rowCount > 0,
  );
}

/**
 * Optional URL override for selection.
 * - `auto` (default): content-driven
 * - `logbook`: Activity only when present
 * - `workbook`: all non-empty tabs including Accounts
 */
export function resolveSelectedSheets(
  sheets: ImportSheetInfo[],
  force: "auto" | "logbook" | "workbook" = "auto",
): ImportSheetKey[] {
  if (force === "logbook") {
    const tx = sheets.find(
      (sheet) =>
        sheet.key === "transactions" &&
        sheet.status === "found" &&
        sheet.rowCount > 0,
    );
    return tx ? ["transactions"] : deriveSelectedSheets(sheets);
  }
  if (force === "workbook") {
    return sheets
      .filter((sheet) => sheet.status === "found" && sheet.rowCount > 0)
      .map((sheet) => sheet.key as ImportSheetKey)
      .sort(
        (a, b) =>
          SHEET_SPECS.findIndex((spec) => spec.key === a) -
          SHEET_SPECS.findIndex((spec) => spec.key === b),
      );
  }
  return deriveSelectedSheets(sheets);
}

/** Primary import CTA when only logbook (+ accounts) is selected. */
export function isLogbookOnlyImport(selectedSheets: ImportSheetKey[]): boolean {
  if (!selectedSheets.includes("transactions")) return false;
  return !selectedSheets.some((key) =>
    LOGBOOK_ADVANCED_SHEET_KEYS.includes(key),
  );
}

export function importCommitLabelKey(
  selectedSheets: ImportSheetKey[],
): "commit.logbook" | "commit.fleet" {
  return isLogbookOnlyImport(selectedSheets)
    ? "commit.logbook"
    : "commit.fleet";
}

/** @deprecated Accounts are linked via transaction mapping — not auto-selected. */
export function ensureAccountsForSelection(
  selected: ImportSheetKey[],
  _sheets: ImportSheetInfo[],
): ImportSheetKey[] {
  return selected;
}

export function applySheetSelection(
  preview: ImportPreview,
  selectedSheets: ImportSheetKey[],
): ImportPreview {
  const selected = new Set(selectedSheets);
  const include = (key: ImportSheetKey) => selected.has(key);

  const rowManifest = preview.rowManifest
    ? filterRowManifest(preview.rowManifest, selectedSheets)
    : undefined;

  const counts = rowManifest
    ? countsFromManifest(rowManifest)
    : {
        accounts: include("accounts") ? preview.accounts : 0,
        holdings: include("holdings") ? preview.holdings : 0,
        transactions: include("transactions") ? preview.transactions : 0,
        closedPositions: include("closed") ? preview.closedPositions : 0,
        dividends: include("dividends") ? preview.dividends : 0,
        budgetEntries: include("budget") ? preview.budgetEntries : 0,
        aumSnapshots: include("aum") ? preview.aumSnapshots : 0,
        momentumSignals: include("momentum") ? preview.momentumSignals : 0,
      };

  const errors = preview.errors.filter((error) => {
    const key = resolveSheetKeyFromTab(error.tab, preview.sheets);
    return key != null && selected.has(key);
  });

  const warnings = preview.warnings.filter((message) => {
    const key = resolveSheetKeyFromWarning(message);
    return key == null || selected.has(key);
  });

  const totalRows = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const totalAum =
    include("aum") || include("holdings") ? preview.totalAum : undefined;

  const summary = summarizeImportPreview(
    { holdings: counts.holdings, warnings, errors },
    { requireHoldings: include("holdings") },
  );

  if (totalRows === 0 && summary.health !== "blocked") {
    summary.health = "blocked";
  }

  const manifestSummary =
    rowManifest != null
      ? summarizeRowManifest(rowManifest, selectedSheets)
      : null;

  return {
    ...preview,
    ...counts,
    totalAum,
    errors,
    warnings,
    summary,
    rowManifest,
    rowManifestStats: manifestSummary?.stats,
    rowManifestBySheet: manifestSummary?.bySheet,
    transactionAccountKeys: include("transactions")
      ? preview.transactionAccountKeys
      : undefined,
    transactionAccountCounts: include("transactions")
      ? preview.transactionAccountCounts
      : undefined,
    transactionDuplicates: include("transactions")
      ? preview.transactionDuplicates
      : undefined,
    instrumentMapProposals: include("transactions")
      ? preview.instrumentMapProposals
      : undefined,
    instrumentTickerOptions: include("transactions")
      ? preview.instrumentTickerOptions
      : undefined,
  };
}

const COUNT_BY_KEY: Record<string, keyof ImportSheetCounts> = {
  accounts: "accounts",
  holdings: "holdings",
  transactions: "transactions",
  closed: "closedPositions",
  dividends: "dividends",
  budget: "budgetEntries",
  aum: "aumSnapshots",
  momentum: "momentumSignals",
};

function normalizeSheetName(name: string) {
  return name.trim().toLowerCase();
}

export function findWorkbookTab(
  sheetNames: string[],
  aliases: string[],
): string | null {
  const normalized = new Map(
    sheetNames.map((name) => [normalizeSheetName(name), name]),
  );
  for (const alias of aliases) {
    const hit = normalized.get(normalizeSheetName(alias));
    if (hit) return hit;
  }
  return null;
}

export function buildSheetMap(
  sheetNames: string[],
  preview: ImportSheetCounts,
): ImportSheetInfo[] {
  return SHEET_SPECS.map((spec) => {
    const tabName = findWorkbookTab(sheetNames, spec.aliases);
    const countKey = COUNT_BY_KEY[spec.key];
    const rowCount = Number(preview[countKey]);
    let status: ImportSheetStatus = "missing";
    if (tabName) {
      status = rowCount > 0 ? "found" : "empty";
    }
    return {
      key: spec.key,
      label: spec.labelKey,
      required: spec.required,
      status,
      tabName,
      rowCount,
    };
  });
}

export function classifyImportIssue(
  error: ImportValidationError,
): ImportIssueSeverity {
  if (error.severity) return error.severity;
  const tab = error.tab.toLowerCase();
  if (tab.includes("holding")) return "blocking";
  if (tab.includes("account")) return "warning";
  return "warning";
}

export function enrichImportIssues(
  errors: ImportValidationError[],
): ImportValidationError[] {
  return errors.map((error) => ({
    ...error,
    severity: classifyImportIssue(error),
    fix: error.fix ?? defaultFixHint(error),
  }));
}

export const TRANSACTION_TYPE_FIX_HINT =
  "Use Buy/Kauf, Sell/Verkauf, Dividend/Dividende, Stock split/Aktiensplit, Transfer in/Einzahlung, Transfer out/Auszahlung, Fee/Gebühr, Staking, or Airdrop.";

export function buildTransactionImportIssue(input: {
  accountName?: string;
  symbol?: string;
  securityName?: string;
  tickerCandidates?: string[];
  typeRaw?: string;
  hasTransactionType: boolean;
  transactionDate?: string;
  dateRaw?: unknown;
  knownAccounts?: string[];
}): Pick<ImportValidationError, "message" | "detail" | "fix" | "field"> {
  const missing: string[] = [];
  const foundParts: string[] = [];

  if (!input.accountName) {
    missing.push("Account");
  } else {
    foundParts.push(`Account “${input.accountName}”`);
  }

  if (!input.symbol) {
    if (input.securityName?.trim()) {
      foundParts.push(`Name “${input.securityName.trim()}”`);
    } else {
      missing.push("Symbol");
    }
  } else {
    foundParts.push(`Symbol “${input.symbol}”`);
  }

  if (!input.hasTransactionType) {
    const typeLabel = input.typeRaw?.trim();
    if (typeLabel) {
      return {
        field: "Type",
        message: `Unrecognized transaction type “${typeLabel}”`,
        detail: foundParts.length
          ? `Found: ${foundParts.join(" · ")}`
          : undefined,
        fix: TRANSACTION_TYPE_FIX_HINT,
      };
    }
    missing.push("Type");
  } else if (input.typeRaw?.trim()) {
    foundParts.push(`Type “${input.typeRaw.trim()}”`);
  }

  if (!input.transactionDate) {
    const dateLabel = input.dateRaw != null ? String(input.dateRaw).trim() : "";
    if (dateLabel) {
      return {
        field: "Date",
        message: `Invalid or unreadable Date — “${dateLabel}”`,
        detail: foundParts.length
          ? `Found: ${foundParts.join(" · ")}`
          : undefined,
        fix: "Use YYYY-MM-DD, DD.MM.YYYY, or a valid Excel date cell.",
      };
    }
    missing.push("Date");
  } else {
    foundParts.push(`Date ${input.transactionDate}`);
  }

  const detail =
    foundParts.length > 0 ? `Found: ${foundParts.join(" · ")}` : undefined;

  let fix: string;
  if (missing.includes("Account") && input.knownAccounts?.length) {
    const sample = input.knownAccounts.slice(0, 6).join(", ");
    const suffix =
      input.knownAccounts.length > 6
        ? ` (+${input.knownAccounts.length - 6} more)`
        : "";
    fix = `Set Account to an exact name from the Accounts tab — e.g. ${sample}${suffix}.`;
  } else if (missing.includes("Type")) {
    fix = TRANSACTION_TYPE_FIX_HINT;
  } else if (missing.includes("Date")) {
    fix = "Add a Date column value in YYYY-MM-DD or DD.MM.YYYY format.";
  } else if (!input.symbol && input.securityName?.trim()) {
    const candidates = input.tickerCandidates?.filter(Boolean) ?? [];
    if (candidates.length > 0) {
      fix = `Could not match “${input.securityName.trim()}” to a Symbol — try ${candidates.join(", ")} in the Symbol column, or add the name on the Holdings tab.`;
    } else {
      fix =
        "Add Symbol, or put the exact security name on the Holdings tab so import can infer the Symbol.";
    }
  } else if (missing.includes("Symbol")) {
    fix =
      "Add the Symbol column, or a security name in Name that matches the Holdings tab.";
  } else if (missing.length >= 3) {
    fix =
      "This row looks like a spacer, subtotal, or section header — delete it or fill Account, Symbol, Type, and Date.";
  } else {
    fix = `Fill in: ${missing.join(", ")}.`;
  }

  const unresolvedTicker =
    !input.symbol && input.securityName?.trim()
      ? `Could not resolve ticker for “${input.securityName.trim()}”`
      : null;

  const message =
    unresolvedTicker && missing.length > 0
      ? `${unresolvedTicker}; missing ${missing.join(", ")}`
      : unresolvedTicker
        ? unresolvedTicker
        : `Missing ${missing.join(", ")}`;

  return {
    field: unresolvedTicker ? "Symbol" : missing[0],
    message,
    detail,
    fix,
  };
}

function defaultFixHint(error: ImportValidationError): string | undefined {
  if (error.fix) return error.fix;
  const msg = error.message.toLowerCase();
  if (msg.includes("unrecognized transaction type")) {
    return TRANSACTION_TYPE_FIX_HINT;
  }
  if (msg.includes("invalid or unreadable date")) {
    return "Use YYYY-MM-DD, DD.MM.YYYY, or a valid Excel date cell.";
  }
  if (msg.includes("missing account") && msg.includes("symbol")) {
    return "Fill Account and Symbol — names must match the Accounts tab exactly.";
  }
  if (msg.includes("symbol") || msg.includes("account")) {
    return "Ensure Symbol and Account columns match the Accounts tab names.";
  }
  if (msg.includes("quantity") || msg.includes("qty")) {
    return "Use a numeric quantity — no text or blanks.";
  }
  if (msg.includes("amount")) {
    return "Use a numeric amount in EUR or your workbook currency.";
  }
  return undefined;
}

export function summarizeImportPreview(
  preview: Pick<ImportPreview, "holdings" | "warnings" | "errors">,
  options?: {
    requireHoldings?: boolean;
    requireAnyRows?: boolean;
  },
): ImportPreviewSummary {
  const enriched = enrichImportIssues(preview.errors);
  const blocking = enriched.filter((e) => e.severity === "blocking").length;
  const warnings =
    enriched.filter((e) => e.severity === "warning").length +
    preview.warnings.length;
  const info = enriched.filter((e) => e.severity === "info").length;

  const requireHoldings = options?.requireHoldings ?? true;

  let health: ImportPreviewSummary["health"] = "ready";
  if (requireHoldings && preview.holdings === 0) {
    health = "blocked";
  } else if (blocking > 0) {
    health = "blocked";
  } else if (warnings > 0) {
    health = "warnings";
  }

  return { blocking, warnings, info, health };
}

export type ImportCommitOptions = {
  acknowledgeHoldingsSync: boolean;
  acknowledgeWarnings: boolean;
  selectedSheets: ImportSheetKey[];
  transactionAccountMapping?: TransactionAccountMapping;
  existingAccounts?: ImportAccountOption[];
  /** Captain ticker overrides keyed by instrument identity. */
  transactionInstrumentMapping?: TransactionInstrumentMapping;
  instrumentMapProposals?: ImportInstrumentMapProposal[];
};

export function canAdvanceFromInspect(
  preview: ImportPreview,
  selectedSheets: ImportSheetKey[],
): { ok: boolean; reason?: ImportGateReason } {
  if (selectedSheets.length === 0) {
    return { ok: false, reason: { key: "selectAtLeastOneTab" } };
  }

  const scoped = applySheetSelection(preview, selectedSheets);

  if (scoped.summary.blocking > 0) {
    return {
      ok: false,
      reason: {
        key:
          scoped.summary.blocking === 1
            ? "fixBlockingIssuesOne"
            : "fixBlockingIssuesMany",
        params: { count: scoped.summary.blocking },
      },
    };
  }

  if (selectedSheets.includes("holdings") && scoped.holdings === 0) {
    return {
      ok: false,
      reason: { key: "holdingsSelectedNoRows" },
    };
  }

  if (importableRowCount(scoped) === 0) {
    return {
      ok: false,
      reason: { key: "noImportableRows" },
    };
  }

  return { ok: true };
}

export function isAccountsSheetLocked(
  _selectedSheets: ImportSheetKey[],
): boolean {
  return false;
}

export function canCommitImport(
  preview: ImportPreview,
  options: ImportCommitOptions,
): { ok: boolean; reason?: ImportGateReason } {
  if (options.selectedSheets.length === 0) {
    return {
      ok: false,
      reason: { key: "selectAtLeastOneTab" },
    };
  }

  const scoped = applySheetSelection(preview, options.selectedSheets);
  const summary = scoped.summary;

  if (importableRowCount(scoped) === 0) {
    return {
      ok: false,
      reason: { key: "noImportableRowsPickTab" },
    };
  }

  if (options.selectedSheets.includes("holdings") && scoped.holdings === 0) {
    return {
      ok: false,
      reason: { key: "holdingsSelectedNoRowsCommit" },
    };
  }

  if (summary.blocking > 0) {
    return {
      ok: false,
      reason: {
        key:
          summary.blocking === 1
            ? "fixBlockingIssuesCommitOne"
            : "fixBlockingIssuesCommitMany",
        params: { count: summary.blocking },
      },
    };
  }

  if (summary.health === "warnings" && !options.acknowledgeWarnings) {
    return {
      ok: false,
      reason: { key: "reviewWarnings" },
    };
  }

  if (
    options.selectedSheets.includes("holdings") &&
    !options.acknowledgeHoldingsSync
  ) {
    return {
      ok: false,
      reason: { key: "confirmHoldingsSync" },
    };
  }

  const accountGate = transactionAccountMappingGate(
    options.selectedSheets.includes("transactions"),
    scoped.transactionAccountKeys ?? [],
    options.transactionAccountMapping ?? {},
    options.existingAccounts ?? [],
  );
  if (!accountGate.ok) {
    return accountGate;
  }

  const instrumentGate = transactionInstrumentMappingGate(
    options.selectedSheets.includes("transactions"),
    options.instrumentMapProposals ?? scoped.instrumentMapProposals,
    options.transactionInstrumentMapping ?? {},
    { entries: preview.rowManifest, accountId: null },
  );
  if (!instrumentGate.ok) {
    return instrumentGate;
  }

  return { ok: true };
}

export function formatImportApiError(body: unknown, fallback: string): string {
  if (!body || typeof body !== "object") return fallback;
  const record = body as Record<string, unknown>;
  if (typeof record.error === "string") return record.error;
  if (typeof record.message === "string") return record.message;
  return fallback;
}

export function importHealthLabelKey(
  health: ImportPreviewSummary["health"],
): `health.${ImportPreviewSummary["health"]}` {
  return `health.${health}`;
}

export function importHealthTone(health: ImportPreviewSummary["health"]) {
  switch (health) {
    case "ready":
      return "text-[hsl(142_76%_50%)]";
    case "warnings":
      return "text-[var(--captain-gold)]";
    case "blocked":
      return "text-[var(--captain-crimson)]";
  }
}
