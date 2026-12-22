/**
 * Pure logbook restore planning — dry-run merge of export JSON / GDPR dump.
 * No DB. Server applies the plan with import-style insert + skip-duplicates.
 */

import {
  LOGBOOK_EXPORT_SCHEMA,
  LOGBOOK_EXPORT_VERSION,
  type LogbookCsvExportRow,
  type LogbookExportDocument,
  parseLogbookExportType,
} from "@/lib/captain/reports/logbook-export-shared";

export type LogbookRestoreSource =
  | { kind: "logbook_export"; document: LogbookExportDocument }
  | {
      kind: "captain_data_export";
      exportedAt: string;
      accounts: LogbookRestoreAccountSeed[];
      transactions: LogbookCsvExportRow[];
    };

export type LogbookRestoreAccountSeed = {
  name: string;
  accountType?: string | null;
  nativeCurrency?: string | null;
};

/** Hard cap for restore payload size (rows). */
export const LOGBOOK_RESTORE_MAX_TRANSACTIONS = 50_000;

export type LogbookRestorePlan = {
  source: LogbookRestoreSource["kind"];
  schemaVersion: number | null;
  exportedAt: string | null;
  accountNames: string[];
  accountsMissing: string[];
  /** Seeds for missing accounts (type/currency when known from full export). */
  missingAccountSeeds: LogbookRestoreAccountSeed[];
  accountsExisting: string[];
  transactionCount: number;
  importable: number;
  skipDuplicate: number;
  skipInvalid: number;
  sampleInvalid: string[];
  transactions: LogbookCsvExportRow[];
  /** True when input was truncated to LOGBOOK_RESTORE_MAX_TRANSACTIONS. */
  truncated: boolean;
};

export function assertLogbookRestoreWithinLimits(
  transactionCount: number,
): void {
  if (transactionCount > LOGBOOK_RESTORE_MAX_TRANSACTIONS) {
    throw new Error("RESTORE_TOO_LARGE");
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const t = value.trim();
  return t.length ? t : null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function mapRawTransaction(
  raw: unknown,
  index: number,
): LogbookCsvExportRow | null {
  const row = asRecord(raw);
  if (!row) return null;

  const transactionDate =
    asString(row.transactionDate) ??
    asString(row.date) ??
    asString(row.Date) ??
    null;
  const symbol =
    asString(row.symbol) ?? asString(row.Symbol) ?? asString(row.ticker);
  const accountName =
    asString(row.accountName) ??
    asString(row.account) ??
    asString(row.Account) ??
    "";
  const transactionType = parseLogbookExportType(
    asString(row.transactionType) ??
      asString(row.type) ??
      asString(row.Type) ??
      "buy",
  );
  const quantity =
    asNumber(row.quantity) ?? asNumber(row.Qty) ?? asNumber(row.qty);
  const amount =
    asNumber(row.amount) ?? asNumber(row.Amount) ?? asNumber(row.amountNative);
  const amountEur =
    asNumber(row.amountEur) ??
    asNumber(row.amount_base) ??
    asNumber(row["Amount Base"]) ??
    asNumber(row["Amount EUR"]) ??
    amount;

  if (
    !transactionDate ||
    !symbol ||
    quantity == null ||
    !(Math.abs(quantity) > 0)
  ) {
    return null;
  }
  if (amount == null && amountEur == null) return null;

  const currency =
    (asString(row.currency) ?? asString(row.Currency) ?? "EUR").toUpperCase() ||
    "EUR";
  const fxRate =
    asNumber(row.fxRate) ??
    asNumber(row["FX Rate"]) ??
    asNumber(row.fx_rate) ??
    1;

  return {
    id: asString(row.id) ?? asString(row.Id) ?? `restore-${index}`,
    transactionDate: transactionDate.slice(0, 10),
    transactionType,
    symbol,
    name: asString(row.name) ?? asString(row.Name),
    accountName,
    quantity,
    price: asNumber(row.price) ?? asNumber(row.Price),
    amount: amount ?? amountEur ?? 0,
    amountEur: amountEur ?? amount ?? 0,
    fxRate: fxRate != null && fxRate > 0 ? fxRate : 1,
    fee: asNumber(row.fee) ?? asNumber(row.Fee),
    tax: asNumber(row.tax) ?? asNumber(row.Tax),
    currency,
    exchange: asString(row.exchange) ?? asString(row.Exchange),
    externalRef:
      asString(row.externalRef) ??
      asString(row.external_ref) ??
      asString(row["External Ref"]),
    notes: asString(row.notes) ?? asString(row.Notes),
  };
}

function mapGdprAccount(raw: unknown): LogbookRestoreAccountSeed | null {
  const row = asRecord(raw);
  if (!row) return null;
  const name = asString(row.name);
  if (!name) return null;
  return {
    name,
    accountType: asString(row.accountType) ?? asString(row.account_type),
    nativeCurrency:
      asString(row.nativeCurrency) ??
      asString(row.baseCurrency) ??
      asString(row.base_currency),
  };
}

/**
 * Accepts Westara logbook export JSON or full captain data export JSON.
 * Returns null when the payload is not a supported restore source.
 */
export function parseLogbookRestoreSource(
  raw: unknown,
): LogbookRestoreSource | null {
  const root = asRecord(raw);
  if (!root) return null;

  // Versioned logbook export
  if (
    root.schema === LOGBOOK_EXPORT_SCHEMA &&
    Array.isArray(root.transactions)
  ) {
    const transactions: LogbookCsvExportRow[] = [];
    for (let i = 0; i < root.transactions.length; i += 1) {
      const mapped = mapRawTransaction(root.transactions[i], i);
      if (mapped) transactions.push(mapped);
    }
    const accountsRaw = Array.isArray(root.accounts) ? root.accounts : [];
    const accounts = accountsRaw
      .map((entry) => {
        const rec = asRecord(entry);
        const name = rec ? asString(rec.name) : null;
        return name ? { name } : null;
      })
      .filter((entry): entry is LogbookExportDocument["accounts"][number] =>
        Boolean(entry),
      );

    const document: LogbookExportDocument = {
      schema: LOGBOOK_EXPORT_SCHEMA,
      version:
        typeof root.version === "number"
          ? root.version
          : LOGBOOK_EXPORT_VERSION,
      exportedAt: asString(root.exportedAt) ?? new Date().toISOString(),
      scope: root.scope === "matching" ? "matching" : "all",
      baseCurrency: (asString(root.baseCurrency) ?? "EUR").toUpperCase(),
      formatNote: asString(root.formatNote) ?? "",
      accounts:
        accounts.length > 0
          ? accounts
          : [
              ...new Set(
                transactions.map((t) => t.accountName).filter(Boolean),
              ),
            ].map((name) => ({ name })),
      transactions,
    };
    return { kind: "logbook_export", document };
  }

  // Full GDPR / captain data export
  if (Array.isArray(root.transactions) && Array.isArray(root.accounts)) {
    const transactions: LogbookCsvExportRow[] = [];
    const accountNameById = new Map<string, string>();
    const accountSeeds: LogbookRestoreAccountSeed[] = [];

    for (const account of root.accounts) {
      const seed = mapGdprAccount(account);
      if (!seed) continue;
      accountSeeds.push(seed);
      const rec = asRecord(account);
      const id = rec ? asString(rec.id) : null;
      if (id) accountNameById.set(id, seed.name);
    }

    for (let i = 0; i < root.transactions.length; i += 1) {
      const rec = asRecord(root.transactions[i]);
      if (!rec) continue;
      const accountId = asString(rec.accountId) ?? asString(rec.account_id);
      const accountName =
        (accountId ? accountNameById.get(accountId) : null) ??
        asString(rec.accountName) ??
        "";
      const mapped = mapRawTransaction(
        {
          ...rec,
          accountName,
          amount: rec.amount ?? rec.amountEur,
        },
        i,
      );
      if (mapped) transactions.push(mapped);
    }

    if (transactions.length === 0 && accountSeeds.length === 0) return null;

    return {
      kind: "captain_data_export",
      exportedAt: asString(root.exportedAt) ?? new Date().toISOString(),
      accounts: accountSeeds,
      transactions,
    };
  }

  // Bare transaction array (power-user scripts)
  if (Array.isArray(raw)) {
    const transactions: LogbookCsvExportRow[] = [];
    for (let i = 0; i < raw.length; i += 1) {
      const mapped = mapRawTransaction(raw[i], i);
      if (mapped) transactions.push(mapped);
    }
    if (transactions.length === 0) return null;
    return {
      kind: "logbook_export",
      document: {
        schema: LOGBOOK_EXPORT_SCHEMA,
        version: LOGBOOK_EXPORT_VERSION,
        exportedAt: new Date().toISOString(),
        scope: "all",
        baseCurrency: "EUR",
        formatNote: "Bare transaction array",
        accounts: [
          ...new Set(transactions.map((t) => t.accountName).filter(Boolean)),
        ].map((name) => ({ name })),
        transactions,
      },
    };
  }

  return null;
}

function collectRestoreAccountSeeds(
  source: LogbookRestoreSource,
  transactions: LogbookCsvExportRow[],
): LogbookRestoreAccountSeed[] {
  const byName = new Map<string, LogbookRestoreAccountSeed>();

  const seeds =
    source.kind === "logbook_export"
      ? source.document.accounts.map((a) => ({
          name: a.name,
          accountType: null as string | null,
          nativeCurrency: null as string | null,
        }))
      : source.accounts;

  for (const seed of seeds) {
    const name = seed.name.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const prev = byName.get(key);
    byName.set(key, {
      name: prev?.name ?? name,
      accountType: seed.accountType ?? prev?.accountType ?? null,
      nativeCurrency: seed.nativeCurrency ?? prev?.nativeCurrency ?? null,
    });
  }

  for (const tx of transactions) {
    const name = tx.accountName?.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const prev = byName.get(key);
    if (!prev) {
      byName.set(key, {
        name,
        accountType: null,
        nativeCurrency: tx.currency || null,
      });
      continue;
    }
    if (!prev.nativeCurrency && tx.currency) {
      byName.set(key, { ...prev, nativeCurrency: tx.currency });
    }
  }

  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function planLogbookRestore(input: {
  source: LogbookRestoreSource;
  existingAccountNames: string[];
  /** Soft keys: `${date}|${account}|${symbol}|${type}|${qty}|${price}|${ref?}` */
  existingSoftKeys: Set<string>;
}): LogbookRestorePlan {
  const existingNames = new Set(
    input.existingAccountNames.map((name) => name.trim().toLowerCase()),
  );

  const allTransactions =
    input.source.kind === "logbook_export"
      ? input.source.document.transactions
      : input.source.transactions;

  assertLogbookRestoreWithinLimits(allTransactions.length);

  const truncated = false;
  const transactions = allTransactions;

  const accountSeeds = collectRestoreAccountSeeds(input.source, transactions);
  const accountNames = accountSeeds.map((seed) => seed.name);

  const missingAccountSeeds = accountSeeds.filter(
    (seed) => !existingNames.has(seed.name.toLowerCase()),
  );
  const accountsMissing = missingAccountSeeds.map((seed) => seed.name);
  const accountsExisting = accountNames.filter((name) =>
    existingNames.has(name.toLowerCase()),
  );

  let importable = 0;
  let skipDuplicate = 0;
  let skipInvalid = 0;
  const sampleInvalid: string[] = [];

  for (const tx of transactions) {
    if (
      !tx.symbol?.trim() ||
      !tx.transactionDate ||
      !(Math.abs(tx.quantity) > 0)
    ) {
      skipInvalid += 1;
      if (sampleInvalid.length < 5) {
        sampleInvalid.push(
          `${tx.transactionDate || "?"} ${tx.symbol || "?"} invalid fields`,
        );
      }
      continue;
    }
    const key = buildLogbookRestoreSoftKey(tx);
    if (input.existingSoftKeys.has(key)) {
      skipDuplicate += 1;
      continue;
    }
    importable += 1;
  }

  return {
    source: input.source.kind,
    schemaVersion:
      input.source.kind === "logbook_export"
        ? input.source.document.version
        : null,
    exportedAt:
      input.source.kind === "logbook_export"
        ? input.source.document.exportedAt
        : input.source.exportedAt,
    accountNames,
    accountsMissing,
    missingAccountSeeds,
    accountsExisting,
    transactionCount: transactions.length,
    importable,
    skipDuplicate,
    skipInvalid,
    sampleInvalid,
    transactions,
    truncated,
  };
}

/** Normalize account type strings from full export / seeds. */
export function normalizeRestoreAccountType(
  raw: string | null | undefined,
): "bank_cash" | "bank_portfolio" | "btc_wallet" | "btc_exchange" | "other" {
  const v = (raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (
    v === "bank_cash" ||
    v === "cash" ||
    v === "bank cash" ||
    v.includes("cash")
  ) {
    if (v.includes("btc") || v.includes("bitcoin")) return "btc_wallet";
    return "bank_cash";
  }
  if (v === "btc_wallet" || v === "bitcoin_wallet" || v === "wallet") {
    return "btc_wallet";
  }
  if (
    v === "btc_exchange" ||
    v === "bitcoin_exchange" ||
    v.includes("exchange")
  ) {
    return v.includes("btc") || v.includes("bitcoin") || v.includes("crypto")
      ? "btc_exchange"
      : "bank_portfolio";
  }
  if (
    v === "bank_portfolio" ||
    v === "portfolio" ||
    v === "brokerage" ||
    v === "depot"
  ) {
    return "bank_portfolio";
  }
  if (v === "other") return "other";
  return "bank_portfolio";
}

export function buildLogbookRestoreSoftKey(tx: {
  transactionDate: string;
  accountName: string;
  symbol: string;
  transactionType: string;
  quantity: number;
  price: number | null;
  externalRef?: string | null;
}): string {
  const ref = tx.externalRef?.trim();
  const parts = [
    tx.transactionDate,
    tx.accountName.trim().toLowerCase(),
    tx.symbol.trim().toUpperCase(),
    tx.transactionType,
    String(tx.quantity),
    String(tx.price ?? ""),
  ];
  if (ref) parts.push(ref);
  return parts.join("|");
}

/** Detect likely logbook/captain JSON restore payloads by shape (not content). */
export function looksLikeLogbookRestoreJson(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return false;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return parseLogbookRestoreSource(parsed) != null;
  } catch {
    return false;
  }
}
