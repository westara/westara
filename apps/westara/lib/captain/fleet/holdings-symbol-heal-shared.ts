import { POSITION_QTY_EPSILON } from "@/lib/captain/fleet/holdings-from-logbook-shared";
import { normalizeSecurityNameKey } from "@/lib/captain/import/import-symbol-resolve-shared";
import { parseOptionalWkn } from "@/lib/captain/pricing/instrument-identity-shared";
import { classifyIdentifier } from "@/lib/captain/pricing/pricing-ticker-shared";
import { knownTickerForWkn } from "@/lib/captain/pricing/wkn-ticker-shared";

export type WknHealInstrumentRef = {
  symbol: string;
  name?: string | null;
  wkn?: string | null;
  pricingTicker?: string | null;
};

export type WknHealHoldingRef = {
  symbol: string;
  name?: string | null;
  accountId?: string;
  quantity?: number;
};

export type WknHealTransactionRef = {
  symbol: string;
  name?: string | null;
  accountId?: string;
};

function namesLikelySame(a: string, b: string): boolean {
  const left = normalizeSecurityNameKey(a);
  const right = normalizeSecurityNameKey(b);
  if (!left || !right || left.length < 4 || right.length < 4) return false;
  return left.includes(right) || right.includes(left);
}

function pricingTickerBase(ticker: string): string {
  const trimmed = ticker.trim();
  if (!trimmed) return "";
  if (trimmed.includes(":")) {
    return trimmed.split(":").pop()?.trim().toUpperCase() ?? "";
  }
  const dot = trimmed.lastIndexOf(".");
  if (dot > 0) return trimmed.slice(0, dot).toUpperCase();
  return trimmed.toUpperCase();
}

function preferredCanonicalSymbol(
  wkn: string,
  candidates: Set<string>,
): string | null {
  if (candidates.size === 0) return null;
  if (candidates.size === 1) return [...candidates][0] ?? null;

  const nonWkn = [...candidates].filter((symbol) => symbol !== wkn);
  if (nonWkn.length === 1) return nonWkn[0] ?? null;
  if (nonWkn.length > 1) {
    return [...nonWkn].sort((a, b) => a.localeCompare(b))[0] ?? null;
  }

  return [...candidates].sort((a, b) => a.localeCompare(b))[0] ?? null;
}

function accountKey(accountId: string | undefined): string {
  return accountId?.trim() || "*";
}

function applyKnownWknTickerAliases(input: {
  holdings: WknHealHoldingRef[];
  transactions: WknHealTransactionRef[];
  remap: Map<string, string>;
}): void {
  const tickerSymbols = new Set(
    [
      ...input.holdings.map((row) => row.symbol.trim().toUpperCase()),
      ...input.transactions.map((row) => row.symbol.trim().toUpperCase()),
    ].filter((symbol) => classifyIdentifier(symbol) === "symbol"),
  );

  for (const row of input.transactions) {
    const wknSymbol = row.symbol.trim().toUpperCase();
    if (classifyIdentifier(wknSymbol) !== "wkn") continue;
    if (input.remap.has(wknSymbol)) continue;

    const wkn = parseOptionalWkn(wknSymbol);
    if (!wkn) continue;

    const knownTicker = knownTickerForWkn(wkn);
    if (!knownTicker || !tickerSymbols.has(knownTicker)) continue;

    input.remap.set(wknSymbol, knownTicker);
  }
}

function applyAccountScopedTickerWknSplits(input: {
  holdings: WknHealHoldingRef[];
  transactions: WknHealTransactionRef[];
  remap: Map<string, string>;
}): void {
  const txsByAccount = new Map<string, WknHealTransactionRef[]>();
  for (const row of input.transactions) {
    const key = accountKey(row.accountId);
    const bucket = txsByAccount.get(key) ?? [];
    bucket.push(row);
    txsByAccount.set(key, bucket);
  }

  const holdingsByAccount = new Map<string, WknHealHoldingRef[]>();
  for (const row of input.holdings) {
    const key = accountKey(row.accountId);
    const bucket = holdingsByAccount.get(key) ?? [];
    bucket.push(row);
    holdingsByAccount.set(key, bucket);
  }

  for (const [account, accountHoldings] of holdingsByAccount) {
    const accountTxs = txsByAccount.get(account) ?? [];
    const tickerHoldings = accountHoldings.filter((holding) => {
      const symbol = holding.symbol.trim().toUpperCase();
      return (
        classifyIdentifier(symbol) === "symbol" &&
        (holding.quantity ?? 0) > POSITION_QTY_EPSILON
      );
    });

    const wknSymbols = [
      ...new Set(
        accountTxs
          .map((row) => row.symbol.trim().toUpperCase())
          .filter((symbol) => classifyIdentifier(symbol) === "wkn"),
      ),
    ];

    for (const wknSymbol of wknSymbols) {
      if (input.remap.has(wknSymbol)) continue;

      const knownTicker = knownTickerForWkn(wknSymbol);
      if (
        knownTicker &&
        tickerHoldings.some(
          (holding) => holding.symbol.trim().toUpperCase() === knownTicker,
        )
      ) {
        input.remap.set(wknSymbol, knownTicker);
        continue;
      }

      if (tickerHoldings.length === 1 && wknSymbols.length === 1) {
        const holding = tickerHoldings[0];
        const loneWkn = wknSymbols[0];
        if (!holding || !loneWkn || loneWkn !== wknSymbol) continue;

        const wknTxName = accountTxs.find(
          (row) => row.symbol.trim().toUpperCase() === loneWkn,
        )?.name;
        if (wknTxName && namesLikelySame(wknTxName, holding.name ?? "")) {
          input.remap.set(loneWkn, holding.symbol.trim().toUpperCase());
        }
      }
    }
  }
}

/** Match a logbook security name to a saved instrument symbol. */
export function resolveInstrumentSymbolForSecurityName(
  name: string | null | undefined,
  instruments: WknHealInstrumentRef[],
): string | null {
  const trimmed = name?.trim();
  if (!trimmed) return null;

  const matches = instruments.filter((inst) =>
    namesLikelySame(trimmed, inst.name ?? ""),
  );
  if (matches.length === 0) return null;
  if (matches.length === 1) {
    return matches[0]?.symbol.trim().toUpperCase() ?? null;
  }

  const exact = matches.filter(
    (inst) =>
      normalizeSecurityNameKey(trimmed) ===
      normalizeSecurityNameKey(inst.name ?? ""),
  );
  const pool = exact.length > 0 ? exact : matches;
  const withWkn = pool.filter((inst) => parseOptionalWkn(inst.wkn ?? ""));
  return (withWkn[0] ?? pool[0])?.symbol.trim().toUpperCase() ?? null;
}

export type TransactionSymbolRepair = {
  fromSymbol: string;
  name: string;
  targetSymbol: string;
};

/** Split wrongly merged tickers when one symbol carries multiple distinct security names. */
export function planTransactionSymbolRepairsFromNames(input: {
  instruments: WknHealInstrumentRef[];
  transactions: Array<{ symbol: string; name?: string | null }>;
}): TransactionSymbolRepair[] {
  const repairs: TransactionSymbolRepair[] = [];
  const seen = new Set<string>();

  for (const tx of input.transactions) {
    const current = tx.symbol.trim().toUpperCase();
    const name = tx.name?.trim();
    if (!name) continue;

    const target = resolveInstrumentSymbolForSecurityName(
      name,
      input.instruments,
    );
    if (!target || target === current) continue;

    const key = `${current}|${normalizeSecurityNameKey(name)}|${target}`;
    if (seen.has(key)) continue;
    seen.add(key);
    repairs.push({ fromSymbol: current, name, targetSymbol: target });
  }

  return repairs;
}

export function buildWknSymbolRemap(input: {
  instruments: WknHealInstrumentRef[];
  holdings: WknHealHoldingRef[];
  transactions: WknHealTransactionRef[];
}): Map<string, string> {
  const remap = new Map<string, string>();
  const holdingSymbols = new Set(
    input.holdings.map((row) => row.symbol.trim().toUpperCase()),
  );
  const wknCandidates = new Map<string, Set<string>>();

  for (const row of input.instruments) {
    const wkn = parseOptionalWkn(row.wkn ?? "");
    if (!wkn) continue;
    const symbol = row.symbol.trim().toUpperCase();
    const bucket = wknCandidates.get(wkn) ?? new Set<string>();
    bucket.add(symbol);
    wknCandidates.set(wkn, bucket);

    const base = pricingTickerBase(row.pricingTicker ?? "");
    if (base && holdingSymbols.has(base) && base !== symbol) {
      const bucketByTicker = wknCandidates.get(wkn) ?? new Set<string>();
      bucketByTicker.add(base);
      wknCandidates.set(wkn, bucketByTicker);
    }
  }

  for (const [wkn, candidates] of wknCandidates) {
    const canonical = preferredCanonicalSymbol(wkn, candidates);
    if (!canonical || canonical === wkn) continue;
    remap.set(wkn, canonical);
  }

  const txNameBySymbol = new Map<string, string>();
  for (const row of input.transactions) {
    const symbol = row.symbol.trim().toUpperCase();
    const name = row.name?.trim();
    if (!name) continue;
    txNameBySymbol.set(symbol, name);
  }

  for (const row of input.transactions) {
    const symbol = row.symbol.trim().toUpperCase();
    if (classifyIdentifier(symbol) !== "wkn") continue;
    const wkn = parseOptionalWkn(symbol);
    if (!wkn) continue;

    let canonical =
      remap.get(wkn) ??
      preferredCanonicalSymbol(
        wkn,
        wknCandidates.get(wkn) ?? new Set([symbol]),
      );

    if (!canonical || canonical === symbol) {
      const txName = txNameBySymbol.get(symbol) ?? row.name?.trim() ?? "";
      if (txName) {
        const nameMatches = input.holdings.filter((holding) => {
          const holdingSymbol = holding.symbol.trim().toUpperCase();
          if (classifyIdentifier(holdingSymbol) !== "symbol") return false;
          if (holdingSymbol === symbol) return false;
          return namesLikelySame(txName, holding.name ?? "");
        });
        if (nameMatches.length === 1) {
          canonical = nameMatches[0]?.symbol.trim().toUpperCase() ?? null;
        }
      }
    }

    if (!canonical || canonical === symbol) continue;
    remap.set(symbol, canonical);
  }

  for (const holding of input.holdings) {
    const wknSymbol = holding.symbol.trim().toUpperCase();
    if (classifyIdentifier(wknSymbol) !== "wkn") continue;
    if (remap.has(wknSymbol)) continue;
    if (
      !input.transactions.some(
        (row) => row.symbol.trim().toUpperCase() === wknSymbol,
      )
    ) {
      continue;
    }

    const tickerMatches = input.holdings.filter((candidate) => {
      const tickerSymbol = candidate.symbol.trim().toUpperCase();
      if (classifyIdentifier(tickerSymbol) !== "symbol") return false;
      if (tickerSymbol === wknSymbol) return false;
      return namesLikelySame(holding.name ?? "", candidate.name ?? "");
    });

    if (tickerMatches.length !== 1) {
      const txName = txNameBySymbol.get(wknSymbol);
      if (!txName) continue;
      const byTxName = input.holdings.filter((candidate) => {
        const tickerSymbol = candidate.symbol.trim().toUpperCase();
        if (classifyIdentifier(tickerSymbol) !== "symbol") return false;
        return namesLikelySame(txName, candidate.name ?? "");
      });
      if (byTxName.length === 1) {
        remap.set(wknSymbol, byTxName[0]?.symbol.trim().toUpperCase() ?? "");
      }
      continue;
    }

    remap.set(wknSymbol, tickerMatches[0]?.symbol.trim().toUpperCase() ?? "");
  }

  applyKnownWknTickerAliases({
    holdings: input.holdings,
    transactions: input.transactions,
    remap,
  });
  applyAccountScopedTickerWknSplits({
    holdings: input.holdings,
    transactions: input.transactions,
    remap,
  });

  for (const [from, to] of [...remap.entries()]) {
    if (!from || !to || from === to) remap.delete(from);
  }

  return remap;
}
