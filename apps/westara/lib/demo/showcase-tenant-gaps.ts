/**
 * The six Showcase gaps, judged with the same filters the pages use.
 * No database. The check script loads stored rows into {@link ShowcaseGapFacts}.
 */

import {
  aiMonthlyPeriodStart,
  familyAiMonthlyCatalogQuota,
} from "@captain/entitlements-shared";
import { sumAuditCredits } from "@/lib/captain/ai/ai-monthly-credits-shared";
import { buildCashHistoryLedger } from "@/lib/captain/budget/budget-cash-history-shared";
import { isBudgetAccountTransferCategory } from "@/lib/captain/budget/budget-categories-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import {
  buildYearForecastTable,
  summarizeMonthCashFlow,
} from "@/lib/captain/budget/budget-shared";
import {
  budgetMonthStartIso,
  budgetNextMonthStartIso,
  budgetNextYearStartIso,
  budgetYearStartIso,
} from "@/lib/captain/budget/budget-transactions-map-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import { isHoldingPriceUnavailable } from "@/lib/captain/pricing/crypto-pricing-route-shared";
import { resolveHoldingPriceFreshness } from "@/lib/captain/pricing/demo-price-freshness-shared";
import {
  computePriceFeedStatus,
  priceFeedInstrumentPresent,
} from "@/lib/captain/pricing/instrument-feed-status-shared";
import {
  priceFeedCacheKey,
  resolveHoldingPriceCache,
} from "@/lib/captain/pricing/price-lookup-shared";

import type { ShowcaseCheckLine } from "./showcase-tenant-checks";
import { SHOWCASE_CLOCK } from "./showcase-tenant-config";
import type { ShowcasePlan } from "./showcase-tenant-plan";
import {
  SHOWCASE_BOOKING_CLEARED,
  SHOWCASE_BOOKING_IMPORT_HASH,
  showcaseRemainingMonths,
} from "./showcase-tenant-plan-horizon";

const WALLET_KEY = "wallet";

/** Family pool the KI-Chat meter reads for a comped household. */
export function showcaseFamilyCreditLimit(): number {
  return familyAiMonthlyCatalogQuota();
}
const BOOKING_CREATED_AT = `${SHOWCASE_CLOCK}T12:00:00.000Z`;

export type ShowcaseSpendFact = {
  date: string;
  flow: "income" | "expense";
  category: string;
  accountType: string;
  cleared: boolean;
  importHash: string | null;
  splitRole: string | null;
};

export type ShowcaseWalletFact = {
  id: string;
  date: string;
  createdAt: string;
  flow: "income" | "expense";
  cents: number;
  category: string;
  cleared: boolean;
  importHash: string | null;
  splitRole: string | null;
};

export type ShowcaseFeedFact = {
  symbol: string;
  assetClass: string;
  lastPrice: number | null;
  priceUpdatedAt: string | null;
  quoteMode: string;
  pricingTicker: string | null;
  isin: string | null;
  coingeckoId: string | null;
  hasInstrument: boolean;
  /** Shared price_cache row for this listing. Absent on the pure plan. */
  cacheFetchedAt?: string | null;
  cachePrice?: number | null;
  cacheCurrency?: string | null;
  cacheSource?: string | null;
  cacheAssetClass?: string | null;
};

export type ShowcasePriceCacheRow = {
  symbol: string;
  assetClass: string;
  fetchedAt: string | null;
  price: number | null;
  currency: string | null;
  source: string | null;
};

/** Attach shared cache rows so the prices gap uses the same demo stamp as Fleet. */
export function applyShowcaseFeedCache(
  feed: readonly ShowcaseFeedFact[],
  rows: readonly ShowcasePriceCacheRow[],
): ShowcaseFeedFact[] {
  const map = new Map(
    rows.map((row) => [priceFeedCacheKey(row.symbol, row.assetClass), row]),
  );
  return feed.map((row) => {
    const hit = resolveHoldingPriceCache(
      map,
      {
        symbol: row.symbol,
        assetClass: row.assetClass,
        pricingTicker: row.pricingTicker,
      },
      { assetClass: row.assetClass, pricingTicker: row.pricingTicker },
    );
    if (!hit?.fetchedAt) return row;
    return {
      ...row,
      cacheFetchedAt: hit.fetchedAt,
      cachePrice: hit.price,
      cacheCurrency: hit.currency,
      cacheSource: hit.source,
      cacheAssetClass: hit.assetClass,
    };
  });
}

export type ShowcaseGapFacts = {
  now: Date;
  spend: readonly ShowcaseSpendFact[];
  chat: readonly {
    owner: string;
    updatedAt: string;
    messageCount: number;
  }[];
  credits: readonly { createdAt: string; metadata: unknown }[];
  creditLimit: number;
  imports: readonly {
    owner: string;
    status: string;
    filename: string;
    completedAt: string | null;
  }[];
  budget: readonly BudgetEntryRow[];
  feed: readonly ShowcaseFeedFact[];
  wallet: {
    openingCents: number;
    endingCents: number;
    rows: readonly ShowcaseWalletFact[];
  } | null;
};

/** Inbox list + not a depot + a real expense. Same gates as Ausgaben. */
export function showcaseSpendRowVisible(row: ShowcaseSpendFact): boolean {
  const inbox = row.cleared === false || row.importHash == null;
  return (
    inbox &&
    row.splitRole !== "identity" &&
    row.accountType !== "bank_portfolio" &&
    row.flow === "expense" &&
    !isBudgetAccountTransferCategory(row.category)
  );
}

export function countShowcaseSpend(
  rows: readonly ShowcaseSpendFact[],
  from: string,
  toExclusive: string,
): number {
  let count = 0;
  for (const row of rows) {
    if (!showcaseSpendRowVisible(row)) continue;
    if (row.date >= from && row.date < toExclusive) count += 1;
  }
  return count;
}

export function showcaseGapFactsFromPlan(
  plan: ShowcasePlan,
  now: Date,
): ShowcaseGapFacts {
  const accountType = new Map(
    plan.accounts.map((row) => [row.key, row.accountType]),
  );
  const spend: ShowcaseSpendFact[] = plan.bookings.map((row) => ({
    date: row.date,
    flow: row.flow,
    category: row.category,
    accountType: accountType.get(row.accountKey) ?? "",
    cleared: SHOWCASE_BOOKING_CLEARED,
    importHash: SHOWCASE_BOOKING_IMPORT_HASH,
    splitRole: null,
  }));
  const wallet = plan.accounts.find((row) => row.key === WALLET_KEY);
  const walletRows: ShowcaseWalletFact[] = plan.bookings
    .filter((row) => row.accountKey === WALLET_KEY)
    .map((row) => ({
      id: row.id,
      date: row.date,
      createdAt: BOOKING_CREATED_AT,
      flow: row.flow,
      cents: row.cents,
      category: row.category,
      cleared: SHOWCASE_BOOKING_CLEARED,
      importHash: SHOWCASE_BOOKING_IMPORT_HASH,
      splitRole: null,
    }));
  return {
    now,
    spend,
    chat: plan.aiConversations.map((row) => ({
      owner: row.owner,
      updatedAt: row.updatedAt,
      messageCount: row.messages.length,
    })),
    credits: plan.aiCredits.map((row) => ({
      createdAt: row.createdAt,
      metadata: {
        billedCredits: row.billedCredits,
        householdId: row.householdId,
        task: "chat",
      },
    })),
    creditLimit: showcaseFamilyCreditLimit(),
    imports: plan.importJobs.map((row) => ({
      owner: row.owner,
      status: row.status,
      filename: row.filename,
      completedAt: row.completedAt,
    })),
    budget: plan.entries.map(entryToBudgetRow),
    feed: plan.holdings.map((row) => ({
      symbol: row.symbol,
      assetClass: row.assetClass,
      lastPrice: row.price,
      priceUpdatedAt: plan.priceMarkedAt,
      quoteMode: row.quoteMode,
      pricingTicker: row.pricingTicker,
      isin: row.isin,
      coingeckoId: row.coingeckoId,
      hasInstrument: row.instrumentId.length > 0,
    })),
    wallet:
      wallet && wallet.openingCents != null && wallet.endingCents != null
        ? {
            openingCents: wallet.openingCents,
            endingCents: wallet.endingCents,
            rows: walletRows,
          }
        : null,
  };
}

export function evaluateShowcaseGaps(
  facts: ShowcaseGapFacts,
): ShowcaseCheckLine[] {
  return [
    spendLine(facts),
    chatLine(facts),
    creditsLine(facts),
    importLine(facts),
    budgetLine(facts),
    pricesLine(facts),
    walletLine(facts),
  ];
}

function spendLine(facts: ShowcaseGapFacts): ShowcaseCheckLine {
  const now = facts.now;
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;
  const prev =
    month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
  const today = now.toISOString().slice(0, 10);
  const current = countShowcaseSpend(
    facts.spend,
    budgetMonthStartIso(year, month),
    budgetNextMonthStartIso(year, month),
  );
  const previous = countShowcaseSpend(
    facts.spend,
    budgetMonthStartIso(prev.year, prev.month),
    budgetNextMonthStartIso(prev.year, prev.month),
  );
  const ytdEnd =
    nextIsoDate(today) < budgetNextYearStartIso(year)
      ? nextIsoDate(today)
      : budgetNextYearStartIso(year);
  const ytd = countShowcaseSpend(facts.spend, budgetYearStartIso(year), ytdEnd);
  const ok = current > 0 && previous > 0 && ytd > 0;
  return gap(ok, "spend", `current=${current} previous=${previous} ytd=${ytd}`);
}

function chatLine(facts: ShowcaseGapFacts): ShowcaseCheckLine {
  const threads = facts.chat
    .filter((row) => row.owner === "jan")
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const latest = threads[0];
  const ok = latest != null && latest.messageCount > 0;
  return gap(
    ok,
    "chat",
    latest ? `messages=${latest.messageCount}` : "messages=0",
  );
}

function creditsLine(facts: ShowcaseGapFacts): ShowcaseCheckLine {
  const start = aiMonthlyPeriodStart(facts.now).getTime();
  const used = sumAuditCredits(
    facts.credits.filter((row) => Date.parse(row.createdAt) >= start),
  );
  const limit = facts.creditLimit;
  const remaining = Math.max(0, limit - used);
  const ok = limit > 0 && used > 0 && remaining > 0;
  return gap(
    ok,
    "credits",
    `used=${used} limit=${limit} remaining=${remaining}`,
  );
}

function importLine(facts: ShowcaseGapFacts): ShowcaseCheckLine {
  const row = facts.imports
    .filter((item) => item.owner === "jan" && item.status === "completed")
    .sort((a, b) =>
      (b.completedAt ?? "").localeCompare(a.completedAt ?? ""),
    )[0];
  const ok = Boolean(row?.filename && row.completedAt);
  return gap(
    ok,
    "import-history",
    ok ? `file=${row?.filename}` : "completed=0",
  );
}

function budgetLine(facts: ShowcaseGapFacts): ShowcaseCheckLine {
  const slots = showcaseRemainingMonths(facts.now);
  const problems: string[] = [];
  for (const slot of slots) {
    const forecast = buildYearForecastTable([...facts.budget], slot.year);
    const income = Math.round(
      (forecast.income.monthTotals[slot.month] ?? 0) * 100,
    );
    const net = Math.round((forecast.netMonthTotals[slot.month] ?? 0) * 100);
    const monthRows = facts.budget.filter(
      (row) => row.year === slot.year && row.month === slot.month,
    );
    const flow = summarizeMonthCashFlow(monthRows);
    const actualIncome = Math.round(flow.incomeActual * 100);
    const actualNet = Math.round(flow.netActual * 100);
    const plannedOk = income > 0 && net >= 0;
    const isCurrent =
      slot.year === facts.now.getUTCFullYear() &&
      slot.month === facts.now.getUTCMonth() + 1;
    const actualOk = !isCurrent || (actualIncome > 0 && actualNet >= 0);
    if (!plannedOk || !actualOk) {
      problems.push(
        `${slot.year}-${String(slot.month).padStart(2, "0")}:income=${income}:net=${net}:actual_income=${actualIncome}:actual_net=${actualNet}`,
      );
    }
  }
  return gap(
    problems.length === 0,
    "budget-months",
    problems.length === 0 ? `months=${slots.length}` : problems.join(" "),
  );
}

function pricesLine(facts: ShowcaseGapFacts): ShowcaseCheckLine {
  const now = facts.now.getTime();
  let stale = 0;
  let unresolved = 0;
  for (const row of facts.feed) {
    const status = feedStatus(row, now);
    if (status === "stale") stale += 1;
    if (status === "unresolved") unresolved += 1;
  }
  return gap(
    stale === 0 && unresolved === 0,
    "prices",
    `stale=${stale} unresolved=${unresolved}`,
  );
}

function walletLine(facts: ShowcaseGapFacts): ShowcaseCheckLine {
  const wallet = facts.wallet;
  if (!wallet) return gap(false, "wallet", "missing");
  const visible = wallet.rows.filter(walletRowVisible);
  const ledger = buildCashHistoryLedger({
    rows: visible.map(walletRow),
    balance: wallet.endingCents / 100,
    walletAccountId: WALLET_KEY,
    open: [],
  });
  let worst = Math.round(ledger.opening * 100);
  let on = "opening";
  for (const entry of ledger.entries) {
    const cents = Math.round(entry.running * 100);
    if (cents < worst) {
      worst = cents;
      on = entry.row.date.slice(0, 10);
    }
  }
  return gap(worst >= 0, "wallet", `min_cents=${worst} on=${on}`);
}

/** Cash history lists income and expense. Spend visibility is expenses only. */
function walletRowVisible(row: ShowcaseWalletFact): boolean {
  return (
    (row.cleared === false || row.importHash == null) &&
    row.splitRole !== "identity"
  );
}

function feedStatus(
  row: ShowcaseFeedFact,
  now: number,
): ReturnType<typeof computePriceFeedStatus> {
  if (row.quoteMode === "statement") return "na";
  const unavailable = isHoldingPriceUnavailable({
    symbol: row.symbol,
    assetClass: row.assetClass,
    instrumentCoingeckoId: row.coingeckoId,
    instrumentIsin: row.isin,
    pricingTicker: row.pricingTicker,
  });
  if (unavailable) return "unresolved";
  // Showcase is a demo tenant. The prices gap follows price_cache when the
  // check loaded a row, and the holding stamp when it did not.
  const resolved = resolveHoldingPriceFreshness({
    isDemo: true,
    holding: {
      assetClass: row.assetClass,
      currency: "EUR",
      quantity: 1,
      avgCost: null,
      costBasisBase: null,
      lastPrice: row.lastPrice,
      lastPriceNative: row.lastPrice,
      marketValue: null,
      priceUpdatedAt: row.priceUpdatedAt,
    },
    cache: row.cacheFetchedAt
      ? {
          fetchedAt: row.cacheFetchedAt,
          price: row.cachePrice ?? null,
          currency: row.cacheCurrency ?? null,
          source: row.cacheSource ?? null,
          assetClass: row.cacheAssetClass ?? row.assetClass,
        }
      : null,
  });
  return computePriceFeedStatus({
    assetClass: row.assetClass,
    hasInstrument: priceFeedInstrumentPresent({
      symbol: row.symbol,
      hasUserInstrument: row.hasInstrument,
    }),
    priceUpdatedAt: resolved.priceUpdatedAt,
    lastPrice: resolved.lastPrice,
    pricingTicker: row.pricingTicker,
    now,
  });
}

function entryToBudgetRow(
  row: ShowcasePlan["entries"][number],
): BudgetEntryRow {
  return {
    id: row.id,
    year: row.year,
    month: row.month,
    category: row.category,
    flow: row.flow,
    entryKind: row.entryKind,
    recurrence: row.recurrence === "" ? null : row.recurrence,
    planned: row.plannedCents / 100,
    actual: row.actualCents / 100,
    variance: (row.actualCents - row.plannedCents) / 100,
    notes: row.notes,
    userId: row.owner,
  };
}

function walletRow(row: ShowcaseWalletFact): BudgetTransactionRow {
  return {
    id: row.id,
    date: row.date,
    payee: "",
    amount: row.cents / 100,
    flow: row.flow,
    category: row.category,
    notes: null,
    accountId: WALLET_KEY,
    statementId: null,
    importHash: row.importHash,
    importNote: null,
    cleared: row.cleared,
    transferPairId: null,
    splitRole:
      row.splitRole === "identity" || row.splitRole === "leg"
        ? row.splitRole
        : null,
    createdAt: row.createdAt,
    updatedAt: row.createdAt,
  };
}

function gap(
  ok: boolean,
  rule: ShowcaseCheckLine["rule"],
  detail: string,
): ShowcaseCheckLine {
  return {
    status: ok ? "PASS" : "FAIL",
    rule,
    member: "jan",
    account: rule === "wallet" ? WALLET_KEY : null,
    detail,
  };
}

function nextIsoDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  return new Date(Date.UTC(year, month - 1, day + 1))
    .toISOString()
    .slice(0, 10);
}
