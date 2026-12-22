/**
 * Read-only consistency check for the Familie Sommer showcase household.
 * Loads only the showcase emails, compares stored rows to the pure plan,
 * and exits non-zero on a mismatch. Prints each member's view counts.
 *
 *   DATABASE_URL=postgres://... pnpm db:check:demo-tenant
 */
import { config } from "dotenv";
import pg from "pg";

import { BUDGET_TRANSACTION_ROLLUP_NOTES } from "../apps/westara/lib/captain/budget/budget-rollup-shared";
import {
  priceFeedLookupSymbols,
  priceHistoryStorageSymbol,
} from "../apps/westara/lib/captain/pricing/price-lookup-shared";
import {
  applyShowcaseLiveMarks,
  latestCloseOnOrBefore,
  type ShowcaseCloseRow,
  showcaseClosesFromRows,
} from "../apps/westara/lib/demo/showcase-live-marks";
import { showcasePriceInstruments } from "../apps/westara/lib/demo/showcase-price-plan";
import { auditShowcasePlan } from "../apps/westara/lib/demo/showcase-tenant-audit";
import {
  evaluateShowcaseChecks,
  evaluateShowcasePriceMarks,
  formatShowcaseCheckLine,
  SHOWCASE_NET_WORTH_TARGET_CENTS,
  SHOWCASE_NET_WORTH_TOLERANCE_CENTS,
  type ShowcaseCheckAccount,
  type ShowcaseCheckBook,
  type ShowcaseCheckBooking,
  type ShowcaseCheckEntry,
  type ShowcaseCheckHolding,
  type ShowcaseCheckLine,
  type ShowcasePriceMarkInput,
} from "../apps/westara/lib/demo/showcase-tenant-checks";
import {
  SHOWCASE,
  SHOWCASE_CLOCK,
} from "../apps/westara/lib/demo/showcase-tenant-config";
import {
  applyShowcaseFeedCache,
  evaluateShowcaseGaps,
  type ShowcaseGapFacts,
  type ShowcasePriceCacheRow,
  type ShowcaseWalletFact,
  showcaseFamilyCreditLimit,
} from "../apps/westara/lib/demo/showcase-tenant-gaps";
import {
  assessShowcaseMembers,
  classifyShowcaseHost,
  type ShowcaseMemberRow,
  showcaseAllEmails,
} from "../apps/westara/lib/demo/showcase-tenant-guard";
import {
  buildShowcasePlan,
  type ShowcasePersonKey,
} from "../apps/westara/lib/demo/showcase-tenant-plan";
import {
  SHOWCASE_MAX_DAILY_JUMP_PCT,
  showcaseDailyTapeProblems,
} from "../apps/westara/lib/demo/showcase-tenant-replay";
import {
  showcaseHouseholdMonthEndCents,
  showcaseSurfaceProblems,
} from "../apps/westara/lib/demo/showcase-tenant-surface";
import { resolveEnvLocal } from "./repo-paths.mts";

const envLocal = resolveEnvLocal();
if (envLocal) config({ path: envLocal });

const plan = buildShowcasePlan();
const emails = showcaseAllEmails();
const violations: string[] = [];

function fail(message: string): void {
  violations.push(message);
}

/** Same demo-household guard the seed uses before it deletes a member row. */
const DEMO_MARKER = `
  user_id IN (
    SELECT showcase_user.id
    FROM users showcase_user
    JOIN household_members showcase_member
      ON showcase_member.user_id = showcase_user.id
    JOIN households showcase_household
      ON showcase_household.id = showcase_member.household_id
    WHERE showcase_household.id = $2
      AND showcase_household.is_demo = true
      AND showcase_household.name = $3
      AND lower(showcase_user.email) = ANY($4::text[])
  )`;

function close(left: number, right: number, tolerance = 0.001): boolean {
  return Math.abs(left - right) <= tolerance;
}

function centsOf(text: string | null): number | null {
  if (text == null) return null;
  const trimmed = text.trim();
  const negative = trimmed.startsWith("-");
  const body = negative ? trimmed.slice(1) : trimmed;
  const [whole, frac = ""] = body.split(".");
  if (!/^\d+$/.test(whole ?? "") || (frac !== "" && !/^\d+$/.test(frac))) {
    return null;
  }
  const cents = Number(whole) * 100 + Number(`${frac}00`.slice(0, 2));
  if (!Number.isFinite(cents)) return null;
  return negative ? -cents : cents;
}

function flowOf(value: string): "income" | "expense" {
  if (value === "income" || value === "expense") return value;
  throw new Error("Showcase check refused a booking flow.");
}

async function loadShowcaseCheckBook(
  client: pg.Client,
  source: ReturnType<typeof buildShowcasePlan>,
): Promise<ShowcaseCheckBook> {
  const accounts: ShowcaseCheckAccount[] = [];
  const bookings: ShowcaseCheckBooking[] = [];
  const holdings: ShowcaseCheckHolding[] = [];
  const entries: ShowcaseCheckEntry[] = [];
  const planOrder = new Map(
    source.accounts.map((row, index) => [row.key, index]),
  );
  for (const person of source.people) {
    await setUser(client, person.id);
    const storedAccounts = await client.query<{
      slug: string;
      account_type: string;
      your_value: string | null;
      remaining_principal: string | null;
      include_in_total: boolean;
      opening_balance: string | null;
      closing_balance: string | null;
    }>(
      `SELECT a.slug, a.account_type,
              a.your_value::text AS your_value,
              a.remaining_principal::text AS remaining_principal,
              a.include_in_total,
              s.opening_balance::text AS opening_balance,
              s.closing_balance::text AS closing_balance
       FROM accounts a
       LEFT JOIN LATERAL (
         SELECT opening_balance, closing_balance
         FROM account_statements
         WHERE account_id = a.id AND user_id = a.user_id
         ORDER BY period_end DESC
         LIMIT 1
       ) s ON true
       WHERE a.user_id = $1`,
      [person.id],
    );
    const bySlug = new Map(storedAccounts.rows.map((row) => [row.slug, row]));
    const planned = source.accounts.filter((row) => row.owner === person.key);
    for (const plannedRow of planned) {
      const stored = bySlug.get(plannedRow.key);
      const cash =
        plannedRow.accountType === "bank_cash" ||
        plannedRow.accountType === "credit_card";
      accounts.push({
        key: plannedRow.key,
        owner: person.key,
        accountType: stored?.account_type ?? plannedRow.accountType,
        openingCents: cash ? centsOf(stored?.opening_balance ?? null) : null,
        endingCents: cash ? centsOf(stored?.closing_balance ?? null) : null,
        yourValueCents: centsOf(stored?.your_value ?? null),
        includeInTotal: stored?.include_in_total ?? false,
        remainingPrincipalCents: centsOf(stored?.remaining_principal ?? null),
      });
      bySlug.delete(plannedRow.key);
    }
    for (const stored of bySlug.values()) {
      const cash =
        stored.account_type === "bank_cash" ||
        stored.account_type === "credit_card";
      accounts.push({
        key: stored.slug,
        owner: person.key,
        accountType: stored.account_type,
        openingCents: cash ? centsOf(stored.opening_balance) : null,
        endingCents: cash ? centsOf(stored.closing_balance) : null,
        yourValueCents: centsOf(stored.your_value),
        includeInTotal: stored.include_in_total,
        remainingPrincipalCents: centsOf(stored.remaining_principal),
      });
    }
    const storedBookings = await client.query<{
      account_key: string;
      date: string;
      category: string | null;
      flow: string;
      amount: string;
    }>(
      `SELECT a.slug AS account_key, t.date::text AS date, t.category,
              t.flow, t.amount::text AS amount
       FROM budget_transactions t
       JOIN accounts a ON a.id = t.account_id AND a.user_id = t.user_id
       WHERE t.user_id = $1`,
      [person.id],
    );
    for (const row of storedBookings.rows) {
      bookings.push({
        owner: person.key,
        accountKey: row.account_key,
        date: row.date.slice(0, 10),
        category: row.category ?? "",
        flow: flowOf(row.flow),
        cents: centsOf(row.amount) ?? 0,
      });
    }
    const storedHoldings = await client.query<{
      account_key: string;
      quantity: string;
      last_price: string;
      market_value: string;
    }>(
      `SELECT a.slug AS account_key, h.quantity::text AS quantity,
              h.last_price::text AS last_price, h.market_value::text AS market_value
       FROM holdings h
       JOIN accounts a ON a.id = h.account_id AND a.user_id = h.user_id
       WHERE h.user_id = $1`,
      [person.id],
    );
    for (const row of storedHoldings.rows) {
      holdings.push({
        owner: person.key,
        accountKey: row.account_key,
        quantity: Number(row.quantity),
        price: Number(row.last_price),
        valueCents: centsOf(row.market_value) ?? 0,
      });
    }
    const storedEntries = await client.query<{
      year: number;
      month: number;
      category: string | null;
      flow: string;
      actual: string;
      notes: string | null;
    }>(
      `SELECT year, month, category, flow, actual::text AS actual, notes
       FROM budget_entries WHERE user_id = $1`,
      [person.id],
    );
    for (const row of storedEntries.rows) {
      entries.push({
        owner: person.key,
        year: row.year,
        month: row.month,
        category: row.category ?? "",
        flow: flowOf(row.flow),
        actualCents: centsOf(row.actual) ?? 0,
        rollup: row.notes === BUDGET_TRANSACTION_ROLLUP_NOTES,
      });
    }
  }
  accounts.sort(
    (left, right) =>
      (planOrder.get(left.key) ?? 1000) - (planOrder.get(right.key) ?? 1000),
  );
  return {
    members: source.people.map((person) => ({ key: person.key })),
    accounts,
    bookings,
    holdings,
    entries,
    netWorthTargetCents: SHOWCASE_NET_WORTH_TARGET_CENTS,
    netWorthToleranceCents: SHOWCASE_NET_WORTH_TOLERANCE_CENTS,
  };
}

async function loadShowcaseGapFacts(
  client: pg.Client,
  source: ReturnType<typeof buildShowcasePlan>,
  book: ShowcaseCheckBook,
): Promise<ShowcaseGapFacts> {
  const spend: ShowcaseGapFacts["spend"] = [];
  const chat: ShowcaseGapFacts["chat"] = [];
  const credits: ShowcaseGapFacts["credits"] = [];
  const imports: ShowcaseGapFacts["imports"] = [];
  const budget: ShowcaseGapFacts["budget"] = [];
  const feed: ShowcaseGapFacts["feed"] = [];
  const walletRows: ShowcaseWalletFact[] = [];
  for (const person of source.people) {
    await setUser(client, person.id);
    const storedSpend = await client.query<{
      date: string;
      flow: string;
      category: string | null;
      account_type: string;
      cleared: boolean;
      import_hash: string | null;
      split_role: string | null;
    }>(
      `SELECT t.date::text AS date, t.flow, t.category, a.account_type,
              t.cleared, t.import_hash, t.split_role
       FROM budget_transactions t
       JOIN accounts a ON a.id = t.account_id AND a.user_id = t.user_id
       WHERE t.user_id = $1`,
      [person.id],
    );
    for (const row of storedSpend.rows) {
      spend.push({
        date: row.date.slice(0, 10),
        flow: flowOf(row.flow),
        category: row.category ?? "",
        accountType: row.account_type,
        cleared: row.cleared,
        importHash: row.import_hash,
        splitRole: row.split_role,
      });
    }
    const storedBudget = await client.query<{
      year: number;
      month: number;
      category: string | null;
      flow: string;
      entry_kind: string;
      recurrence: string | null;
      planned: string;
      actual: string;
      notes: string | null;
    }>(
      `SELECT year, month, category, flow, entry_kind, recurrence,
              planned::text AS planned, actual::text AS actual, notes
       FROM budget_entries WHERE user_id = $1`,
      [person.id],
    );
    for (const row of storedBudget.rows) {
      const planned = (centsOf(row.planned) ?? 0) / 100;
      const actual = (centsOf(row.actual) ?? 0) / 100;
      const kind = row.entry_kind;
      budget.push({
        id: `${person.key}:${row.year}:${row.month}:${row.category}:${row.flow}`,
        year: row.year,
        month: row.month,
        category: row.category ?? "",
        flow: flowOf(row.flow),
        entryKind:
          kind === "fixed" || kind === "variable" || kind === "one_time"
            ? kind
            : "variable",
        recurrence:
          row.recurrence === "monthly" ||
          row.recurrence === "quarterly" ||
          row.recurrence === "yearly" ||
          row.recurrence === "half_yearly"
            ? row.recurrence
            : null,
        planned,
        actual,
        variance: actual - planned,
        notes: row.notes,
        userId: person.key,
      });
    }
    const storedFeed = await client.query<{
      symbol: string;
      asset_class: string;
      last_price: string | null;
      price_updated_at: string | null;
      pricing_ticker: string | null;
      isin: string | null;
      coingecko_id: string | null;
      quote_mode: string | null;
      has_instrument: boolean;
    }>(
      `SELECT h.symbol, h.asset_class::text AS asset_class, h.last_price::text AS last_price,
              h.price_updated_at::text AS price_updated_at,
              ui.pricing_ticker, ui.isin, ui.coingecko_id,
              ui.quote_mode::text AS quote_mode,
              (ui.id IS NOT NULL) AS has_instrument
       FROM holdings h
       LEFT JOIN user_instruments ui
         ON ui.user_id = h.user_id AND ui.symbol = h.symbol
       WHERE h.user_id = $1`,
      [person.id],
    );
    for (const row of storedFeed.rows) {
      feed.push({
        symbol: row.symbol,
        assetClass: row.asset_class,
        lastPrice: row.last_price == null ? null : Number(row.last_price),
        priceUpdatedAt: row.price_updated_at,
        quoteMode: row.quote_mode ?? "market",
        pricingTicker: row.pricing_ticker,
        isin: row.isin,
        coingeckoId: row.coingecko_id,
        hasInstrument: row.has_instrument,
      });
    }
    if (person.key === "jan") {
      const storedChat = await client.query<{
        updated_at: string;
        messages: unknown;
      }>(
        `SELECT updated_at::text AS updated_at, messages
         FROM ai_conversations WHERE user_id = $1`,
        [person.id],
      );
      for (const row of storedChat.rows) {
        const messages = Array.isArray(row.messages)
          ? row.messages
          : typeof row.messages === "string"
            ? (JSON.parse(row.messages) as unknown[])
            : [];
        chat.push({
          owner: person.key,
          updatedAt: row.updated_at,
          messageCount: Array.isArray(messages) ? messages.length : 0,
        });
      }
      const storedCredits = await client.query<{
        created_at: string;
        metadata: unknown;
      }>(
        `SELECT created_at::text AS created_at, metadata
         FROM audit_log
         WHERE user_id = $1 AND action = 'ai_chat'`,
        [person.id],
      );
      for (const row of storedCredits.rows) {
        credits.push({
          createdAt: row.created_at,
          metadata: row.metadata,
        });
      }
      const storedImports = await client.query<{
        filename: string;
        status: string;
        completed_at: string | null;
      }>(
        `SELECT filename, status, completed_at::text AS completed_at
         FROM import_jobs WHERE user_id = $1`,
        [person.id],
      );
      for (const row of storedImports.rows) {
        imports.push({
          owner: person.key,
          status: row.status,
          filename: row.filename,
          completedAt: row.completed_at,
        });
      }
      const storedWallet = await client.query<{
        id: string;
        date: string;
        created_at: string;
        flow: string;
        amount: string;
        category: string | null;
        cleared: boolean;
        import_hash: string | null;
        split_role: string | null;
      }>(
        `SELECT t.id::text AS id, t.date::text AS date, t.created_at::text AS created_at,
                t.flow, t.amount::text AS amount, t.category, t.cleared,
                t.import_hash, t.split_role
         FROM budget_transactions t
         JOIN accounts a ON a.id = t.account_id AND a.user_id = t.user_id
         WHERE t.user_id = $1 AND a.slug = 'wallet'`,
        [person.id],
      );
      for (const row of storedWallet.rows) {
        walletRows.push({
          id: row.id,
          date: row.date.slice(0, 10),
          createdAt: row.created_at,
          flow: flowOf(row.flow),
          cents: centsOf(row.amount) ?? 0,
          category: row.category ?? "",
          cleared: row.cleared,
          importHash: row.import_hash,
          splitRole: row.split_role,
        });
      }
    }
  }
  const wallet = book.accounts.find((row) => row.key === "wallet");
  const lookupSymbols = [
    ...new Set(
      feed.flatMap((row) =>
        priceFeedLookupSymbols({
          symbol: row.symbol,
          assetClass: row.assetClass,
          pricingTicker: row.pricingTicker,
        }),
      ),
    ),
  ];
  let cacheRows: ShowcasePriceCacheRow[] = [];
  if (lookupSymbols.length > 0) {
    const storedCache = await client.query<{
      symbol: string;
      asset_class: string;
      price: string | null;
      currency: string | null;
      source: string | null;
      fetched_at: string | null;
    }>(
      `SELECT symbol, asset_class::text AS asset_class, price::text AS price,
              currency, source, fetched_at::text AS fetched_at
       FROM price_cache
       WHERE symbol = ANY($1::text[])`,
      [lookupSymbols],
    );
    cacheRows = storedCache.rows.map((row) => ({
      symbol: row.symbol,
      assetClass: row.asset_class,
      fetchedAt: row.fetched_at,
      price: row.price == null ? null : Number(row.price),
      currency: row.currency?.trim() || null,
      source: row.source,
    }));
  }
  return {
    now: new Date(),
    spend,
    chat,
    credits,
    creditLimit: showcaseFamilyCreditLimit(),
    imports,
    budget,
    feed: applyShowcaseFeedCache(feed, cacheRows),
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

async function setUser(client: pg.Client, userId: string): Promise<void> {
  await client.query("SELECT set_config('app.current_user_id', $1, true)", [
    userId,
  ]);
}

async function main(): Promise<void> {
  let checkLines: ShowcaseCheckLine[] = [];
  const audit = auditShowcasePlan(plan);
  for (const item of audit) fail(item);
  const url = process.env.DATABASE_URL?.trim() ?? "";
  if (!url) {
    console.error("DATABASE_URL is required.");
    process.exit(1);
  }
  const host = classifyShowcaseHost(url);
  if (host.hostClass === "production") {
    console.error("Showcase check refused a production host.");
    process.exit(1);
  }
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query("BEGIN READ ONLY");
    const instruments = showcasePriceInstruments(plan.holdings);
    const closeRows = await client.query<ShowcaseCloseRow>(
      `SELECT symbol, asset_class::text AS asset_class, price_date::text AS price_date,
              close::text AS close
       FROM price_history
       WHERE symbol = ANY($1::text[]) AND price_date <= $2::date`,
      [instruments.map((row) => row.storageSymbol), SHOWCASE_CLOCK],
    );
    const closes = showcaseClosesFromRows(instruments, closeRows.rows);
    applyShowcaseLiveMarks(plan.holdings, plan.logbook, closes, SHOWCASE_CLOCK);
    const markRows: ShowcasePriceMarkInput[] = [];
    const users = await client.query<{
      id: string;
      email: string;
      password_hash: string | null;
      email_verified: Date | null;
    }>(
      `SELECT id, lower(email) AS email, password_hash, email_verified
       FROM users WHERE lower(email) = ANY($1::text[])`,
      [emails],
    );
    const seen = new Map<string, ShowcaseMemberRow>();
    for (const user of users.rows) {
      const person = plan.people.find((row) => row.email === user.email);
      if (!person) fail(`Unexpected user ${user.email}`);
      else if (person.login) {
        if (!user.password_hash || user.email_verified == null) {
          fail(`${user.email} cannot sign in`);
        }
      } else if (user.password_hash != null || user.email_verified != null) {
        fail(`${user.email} has a login`);
      }
      await setUser(client, user.id);
      const members = await client.query<{
        email: string;
        household_id: string;
        household_name: string;
        is_demo: boolean;
        role: string;
      }>(
        `SELECT lower(u.email) AS email, h.id AS household_id, h.name AS household_name,
                h.is_demo, hm.role
         FROM household_members hm
         JOIN households h ON h.id = hm.household_id
         JOIN users u ON u.id = hm.user_id
         WHERE hm.household_id IN (
           SELECT id FROM households WHERE owner_id = $1
           UNION
           SELECT household_id FROM household_members WHERE user_id = $1
         )`,
        [user.id],
      );
      for (const row of members.rows) {
        seen.set(`${row.email}:${row.household_id}`, {
          email: row.email,
          householdId: row.household_id,
          householdName: row.household_name,
          isDemo: row.is_demo,
          role: row.role,
        });
      }
    }
    const assessed = assessShowcaseMembers([...seen.values()]);
    if (!assessed.ok || !assessed.replace) {
      fail(assessed.ok ? "Showcase household is missing." : assessed.message);
    }
    const views = {} as Record<
      ShowcasePersonKey,
      {
        accounts: number;
        bookings: number;
        holdings: number;
        investedCents: number;
      }
    >;
    for (const person of plan.people) {
      await setUser(client, person.id);
      const accounts = await client.query<{
        id: string;
        your_value: string | null;
        remaining_principal: string | null;
        include_in_total: boolean;
      }>(
        `SELECT id, your_value::text, remaining_principal::text, include_in_total
         FROM accounts WHERE user_id = $1`,
        [person.id],
      );
      const bookings = await client.query<{
        id: string;
        account_id: string;
        amount: string;
        flow: string;
      }>(
        `SELECT id, account_id, amount::text, flow
         FROM budget_transactions WHERE user_id = $1`,
        [person.id],
      );
      const holdings = await client.query<{
        id: string;
        quantity: string;
        last_price: string;
        market_value: string;
        cost_basis: string | null;
      }>(
        `SELECT id, quantity::text, last_price::text, market_value::text,
                cost_basis::text AS cost_basis
         FROM holdings WHERE user_id = $1`,
        [person.id],
      );
      const expectedAccounts = plan.accounts.filter(
        (row) => row.owner === person.key,
      );
      const expectedBookings = plan.bookings.filter(
        (row) => row.owner === person.key,
      );
      const expectedHoldings = plan.holdings.filter(
        (row) => row.owner === person.key,
      );
      if (accounts.rows.length !== expectedAccounts.length) {
        fail(
          `${person.key} accounts ${accounts.rows.length} != ${expectedAccounts.length}`,
        );
      }
      if (bookings.rows.length !== expectedBookings.length) {
        fail(
          `${person.key} bookings ${bookings.rows.length} != ${expectedBookings.length}`,
        );
      }
      if (holdings.rows.length !== expectedHoldings.length) {
        fail(
          `${person.key} holdings ${holdings.rows.length} != ${expectedHoldings.length}`,
        );
      }
      const invested = holdings.rows.reduce(
        (sum, row) => sum + Math.round(Number(row.market_value) * 100),
        0,
      );
      views[person.key] = {
        accounts: accounts.rows.length,
        bookings: bookings.rows.length,
        holdings: holdings.rows.length,
        investedCents: invested,
      };
      for (const holding of expectedHoldings) {
        const stored = holdings.rows.find((row) => row.id === holding.id);
        if (!stored) {
          fail(`Missing holding ${holding.key}`);
          continue;
        }
        if (!close(Number(stored.quantity), holding.quantity, 1e-4)) {
          fail(`${holding.key} quantity drifted`);
        }
        if (!close(Number(stored.last_price), holding.price, 1e-4)) {
          fail(`${holding.key} price drifted`);
        }
        if (!close(Number(stored.market_value), holding.valueCents / 100)) {
          fail(`${holding.key} value drifted`);
        }
        const storedCost =
          stored.cost_basis == null
            ? null
            : Math.round(Number(stored.cost_basis) * 100);
        if (storedCost !== holding.costCents) {
          fail(`${holding.key} cost drifted`);
        }
        const latest =
          holding.quoteMode === "statement"
            ? { close: holding.price }
            : latestCloseOnOrBefore(
                closes.get(priceHistoryStorageSymbol(holding)) ?? [],
                SHOWCASE_CLOCK,
              );
        markRows.push({
          key: holding.key,
          owner: holding.owner,
          quantity: Number(stored.quantity),
          valueCents: Math.round(Number(stored.market_value) * 100),
          close: latest?.close ?? null,
        });
      }
      const byAccount = new Map<string, number>();
      for (const row of bookings.rows) {
        const cents = Math.round(Number(row.amount) * 100);
        const signed = row.flow === "income" ? cents : -cents;
        byAccount.set(
          row.account_id,
          (byAccount.get(row.account_id) ?? 0) + signed,
        );
      }
      for (const account of expectedAccounts) {
        if (
          account.accountType !== "bank_cash" &&
          account.accountType !== "credit_card"
        ) {
          continue;
        }
        const net = byAccount.get(account.id) ?? 0;
        if (account.accountType === "credit_card") {
          if (net !== account.endingCents)
            fail(`${account.key} card net drifted`);
          continue;
        }
        if ((account.openingCents ?? 0) + net !== account.endingCents) {
          fail(`${account.key} balance drifted`);
        }
      }
      if (assessed.ok && assessed.householdId) {
        const marked = [
          person.id,
          assessed.householdId,
          SHOWCASE.householdName,
          emails,
        ] as const;
        const jobs = await client.query<{
          id: string;
          filename: string;
          status: string;
        }>(
          `SELECT id, filename, status FROM import_jobs
           WHERE user_id = $1 AND ${DEMO_MARKER}`,
          [...marked],
        );
        const expectedJobs = plan.importJobs.filter(
          (row) => row.owner === person.key,
        );
        if (jobs.rows.length !== expectedJobs.length) {
          fail(
            `${person.key} import_jobs ${jobs.rows.length} != ${expectedJobs.length}`,
          );
        }
        for (const row of expectedJobs) {
          const stored = jobs.rows.find((job) => job.id === row.id);
          if (
            !stored ||
            stored.filename !== row.filename ||
            stored.status !== row.status
          ) {
            fail(`Import job ${row.filename} drifted`);
          }
        }
        const threads = await client.query<{
          id: string;
          title: string;
          messages: number;
        }>(
          `SELECT id, title, jsonb_array_length(messages)::int AS messages
           FROM ai_conversations
           WHERE user_id = $1 AND ${DEMO_MARKER}`,
          [...marked],
        );
        const expectedThreads = plan.aiConversations.filter(
          (row) => row.owner === person.key,
        );
        if (threads.rows.length !== expectedThreads.length) {
          fail(
            `${person.key} ai_conversations ${threads.rows.length} != ${expectedThreads.length}`,
          );
        }
        for (const row of expectedThreads) {
          const stored = threads.rows.find((thread) => thread.id === row.id);
          if (
            !stored ||
            stored.title !== row.title ||
            stored.messages !== row.messages.length
          ) {
            fail(`AI conversation ${row.title} drifted`);
          }
        }
      }
    }
    const loan = plan.accounts.find((row) => row.key === "loan");
    const home = plan.accounts.find((row) => row.key === "home");
    const jan = plan.people.find((row) => row.key === "jan");
    if (loan && home && jan) {
      await setUser(client, jan.id);
      const storedLoan = await client.query<{ remaining_principal: string }>(
        `SELECT remaining_principal::text FROM accounts WHERE id = $1`,
        [loan.id],
      );
      const storedHome = await client.query<{
        your_value: string;
        include_in_total: boolean;
        linked_loan_account_id: string | null;
      }>(
        `SELECT your_value::text, include_in_total, linked_loan_account_id
         FROM accounts WHERE id = $1`,
        [home.id],
      );
      if (!close(Number(storedLoan.rows[0]?.remaining_principal), 200_000)) {
        fail("Stored mortgage is not 200,000 EUR");
      }
      if (
        !close(Number(storedHome.rows[0]?.your_value), 420_000) ||
        storedHome.rows[0]?.include_in_total !== true ||
        storedHome.rows[0]?.linked_loan_account_id !== loan.id
      ) {
        fail("Stored home is not the linked 420,000 EUR flat");
      }
    }
    for (const key of ["kita", "power", "ticket"] as const) {
      const contract = plan.contracts.find((row) => row.key === key);
      const owner = plan.people.find((row) => row.key === contract?.owner);
      if (!contract || !owner) continue;
      await setUser(client, owner.id);
      const stored = await client.query<{ last_amount: string }>(
        `SELECT last_amount::text FROM household_contracts WHERE id = $1`,
        [contract.id],
      );
      if (!close(Number(stored.rows[0]?.last_amount), contract.cents / 100)) {
        fail(`${key} amount drifted`);
      }
    }
    if (assessed.ok && assessed.householdId) {
      let fundCount = 0;
      const snapRows: {
        owner: string;
        date: string;
        totalCents: number;
      }[] = [];
      for (const person of plan.people) {
        await setUser(client, person.id);
        const funds = await client.query<{ n: number }>(
          `SELECT count(*)::int AS n
           FROM holdings h
           JOIN user_instruments ui
             ON ui.user_id = h.user_id
            AND upper(ui.symbol) = upper(h.symbol)
           WHERE h.user_id = $1
             AND ui.quote_mode = 'statement'
             AND h.market_value > 0`,
          [person.id],
        );
        fundCount += Number(funds.rows[0]?.n ?? 0);
        const snaps = await client.query<{ date: string; total: string }>(
          `SELECT snapshot_date::text AS date, total_aum::text AS total
           FROM aum_snapshots WHERE user_id = $1`,
          [person.id],
        );
        for (const row of snaps.rows) {
          const total = Number(row.total);
          if (!Number.isFinite(total)) continue;
          snapRows.push({
            owner: person.key,
            date: row.date.slice(0, 10),
            totalCents: Math.round(total * 100),
          });
        }
      }
      const jan = plan.people.find((person) => person.key === "jan");
      if (jan) await setUser(client, jan.id);
      const goals = await client.query<{ n: number }>(
        `SELECT count(*)::int AS n
         FROM savings_goals WHERE household_id = $1`,
        [assessed.householdId],
      );
      for (const problem of showcaseSurfaceProblems({
        fundCount,
        goalCount: Number(goals.rows[0]?.n ?? 0),
        monthCents: showcaseHouseholdMonthEndCents(snapRows),
      })) {
        fail(problem);
      }
      // Daily 1J tape: no missing day, no single-day jump over the limit.
      for (const problem of showcaseDailyTapeProblems(
        snapRows,
        SHOWCASE_MAX_DAILY_JUMP_PCT,
      )) {
        fail(problem);
      }
    }
    const book = await loadShowcaseCheckBook(client, plan);
    const gapFacts = await loadShowcaseGapFacts(client, plan, book);
    checkLines = [
      ...evaluateShowcaseChecks(book),
      ...evaluateShowcasePriceMarks({
        holdings: markRows,
        accounts: book.accounts,
        targetCents: SHOWCASE_NET_WORTH_TARGET_CENTS,
        toleranceCents: SHOWCASE_NET_WORTH_TOLERANCE_CENTS,
      }),
      ...evaluateShowcaseGaps(gapFacts),
    ];
    await client.query("COMMIT");
    for (const person of plan.people) {
      const view = views[person.key];
      console.log(
        `${person.key} accounts=${view?.accounts ?? 0} bookings=${view?.bookings ?? 0} holdings=${view?.holdings ?? 0} invested_eur=${((view?.investedCents ?? 0) / 100).toFixed(2)}`,
      );
    }
    console.log(
      `household=${SHOWCASE.householdName} persona=${SHOWCASE.persona} savings_rate=${plan.savingsRate.toFixed(4)}`,
    );
    for (const line of checkLines) {
      console.log(formatShowcaseCheckLine(line));
    }
  } finally {
    await client.end();
  }
  if (checkLines.some((line) => line.status === "FAIL")) {
    violations.push("A showcase rule failed.");
  }
  if (violations.length > 0) {
    for (const item of violations) {
      console.log(`FAIL guard member=* account=* ${item}`);
      console.error(item);
    }
    process.exit(1);
  }
  console.log("Showcase consistency ok.");
}

main().catch((error: unknown) => {
  const message =
    error instanceof Error ? error.message : "Showcase check failed.";
  console.error(message);
  process.exit(1);
});
