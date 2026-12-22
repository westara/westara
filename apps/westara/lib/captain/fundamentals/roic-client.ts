import "server-only";

import {
  buildFundamentalsSnapshot,
  type EquityFundamentalsSnapshot,
  hasAnyFundamentals,
  roicIdentifierCandidates,
} from "@/lib/captain/fundamentals/fundamentals-shared";

const ROIC_BASE = "https://api.roic.ai";

function num(value: unknown): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

async function roicGet(
  path: string,
  apiKey: string,
  query?: Record<string, string>,
): Promise<unknown | null> {
  const url = new URL(`${ROIC_BASE}${path}`);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      url.searchParams.set(k, v);
    }
  }

  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Accept: "application/json",
    },
    next: { revalidate: 0 },
  });

  if (res.status === 429) {
    throw new Error("roic_rate_limit");
  }
  if (!res.ok) return null;

  return res.json();
}

type RoicPage<T> = { data?: T[] };

/** Process-local resolve cache — search burns free-tier quota; reuse within TTL. */
const ROIC_ID_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const roicIdCache = new Map<
  string,
  { identifier: string | null; expiresAt: number }
>();

async function resolveRoicIdentifier(
  symbol: string,
  apiKey: string,
): Promise<string | null> {
  // Prefer search (1 request) over probing NASDAQ/NYSE/AMEX sequentially —
  // free tier is ~5 req/min; cold fundamentals already need ~5 metric calls.
  const bare = symbol
    .trim()
    .toUpperCase()
    .replace(/^[A-Z]+:/, "");
  const cacheKey = bare || symbol.trim().toUpperCase();
  const cached = roicIdCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.identifier;
  }

  let resolved: string | null = null;

  if (symbol.includes(":")) {
    const profile = await roicGet(
      `/v3.0.0/tickers/${encodeURIComponent(symbol.trim().toUpperCase())}`,
      apiKey,
    );
    if (profile && typeof profile === "object" && "symbol" in profile) {
      const sym = (profile as { symbol?: string }).symbol;
      if (sym) resolved = sym;
    }
  }

  if (!resolved) {
    const search = (await roicGet("/v3.0.0/tickers/search", apiKey, {
      query: bare,
      search_by: "symbol",
      limit: "8",
    })) as RoicPage<{
      symbol?: string;
      is_primary?: boolean;
      type?: string;
    }> | null;

    const rows = search?.data ?? [];
    const primary =
      rows.find((r) => r.is_primary && r.type === "stock" && r.symbol) ??
      rows.find((r) => r.is_primary && r.symbol) ??
      rows.find((r) => r.symbol);
    if (primary?.symbol) resolved = primary.symbol;
  }

  if (!resolved) {
    // Last resort: first exchange-qualified candidate only (avoid 3× head probes).
    const firstQualified = roicIdentifierCandidates(symbol).find((id) =>
      id.includes(":"),
    );
    if (firstQualified) {
      const profile = await roicGet(
        `/v3.0.0/tickers/${encodeURIComponent(firstQualified)}`,
        apiKey,
      );
      if (profile && typeof profile === "object" && "symbol" in profile) {
        const sym = (profile as { symbol?: string }).symbol;
        if (sym) resolved = sym;
      }
    }
  }

  roicIdCache.set(cacheKey, {
    identifier: resolved,
    expiresAt: Date.now() + ROIC_ID_CACHE_TTL_MS,
  });
  return resolved;
}

/**
 * Free ROIC plans allow **annual** fundamentals only; TTM/quarterly return 402
 * (`fundamentals_period_restricted`). Prefer annual for broad compatibility.
 */
const ROIC_PERIOD = "annual";

async function firstPeriodMetrics(
  path: string,
  identifier: string,
  apiKey: string,
): Promise<Record<string, unknown> | null> {
  const page = (await roicGet(
    `${path}/${encodeURIComponent(identifier)}`,
    apiKey,
    { period_type: ROIC_PERIOD, limit: "1", order: "desc" },
  )) as RoicPage<Record<string, unknown>> | null;

  const row = page?.data?.[0];
  return row ?? null;
}

/**
 * Fetch a thin fundamental snapshot from ROIC.ai (statements + pre-calc ratios).
 * Prefer for ROIC / debt metrics when `ROIC_API_KEY` is set.
 *
 * Request budget (cold path): resolve ≤2 calls + 3 parallel metric endpoints
 * + income (growth) — keep lean for free-tier 5 req/min.
 */
export async function fetchRoicFundamentals(
  symbol: string,
  apiKey: string,
): Promise<EquityFundamentalsSnapshot | null> {
  const identifier = await resolveRoicIdentifier(symbol, apiKey);
  if (!identifier) return null;

  const [multiples, profitability, credit, income] = await Promise.all([
    firstPeriodMetrics("/v3.0.0/fundamental/multiples", identifier, apiKey),
    firstPeriodMetrics(
      "/v3.0.0/fundamental/ratios/profitability",
      identifier,
      apiKey,
    ),
    firstPeriodMetrics("/v3.0.0/fundamental/ratios/credit", identifier, apiKey),
    roicGet(
      `/v3.0.0/fundamental/income-statement/${encodeURIComponent(identifier)}`,
      apiKey,
      { period_type: ROIC_PERIOD, limit: "2", order: "desc" },
    ) as Promise<RoicPage<Record<string, unknown>> | null>,
  ]);

  const asOf =
    (multiples?.period_end_date as string | undefined) ??
    (profitability?.period_end_date as string | undefined) ??
    null;

  let revenueGrowthYoy: number | null = null;
  const incomeRows = income?.data ?? [];
  const latestSales = num(incomeRows[0]?.is_sales_revenue_turnover);
  const priorSales = num(incomeRows[1]?.is_sales_revenue_turnover);
  if (latestSales != null && priorSales != null && priorSales > 0) {
    revenueGrowthYoy = ((latestSales - priorSales) / priorSales) * 100;
  }

  // pe_ratio on annual is still the best free-tier P/E; label remains peTtm in UI
  // (display “P/E” without claiming TTM when asOf is a fiscal year-end).
  const snapshot = buildFundamentalsSnapshot({
    symbol,
    peTtm: num(multiples?.pe_ratio),
    roic: num(profitability?.return_on_inv_capital),
    revenueGrowthYoy,
    netDebtToEbitda: num(credit?.net_debt_to_ebitda),
    // Dividend yield not reliably available on free annual ratios; Finnhub may fill.
    dividendYield: null,
    asOf: typeof asOf === "string" ? asOf.slice(0, 10) : null,
    source: "roic",
  });

  return hasAnyFundamentals(snapshot) ? snapshot : null;
}
