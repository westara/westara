import { BUDGET_ACCOUNT_TRANSFER_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";
/**
 * Ledger close for the Familie Sommer book: lots, sweeps, budget, snapshots.
 */

import { BUDGET_TRANSACTION_ROLLUP_NOTES } from "@/lib/captain/budget/budget-rollup-shared";
import { normalizeRulePattern } from "@/lib/captain/budget/budget-rule-conflicts-shared";

import {
  SHOWCASE,
  SHOWCASE_CLOCK,
  SHOWCASE_CRYPTO_BUYS,
  SHOWCASE_OPENING_DATE,
  type ShowcasePersonKey,
} from "./showcase-tenant-config";
import { buildContracts } from "./showcase-tenant-plan-flow";
import { appendShowcaseHorizonBookings } from "./showcase-tenant-plan-horizon";
import {
  cents,
  dateOn,
  type Month,
  months,
  NON_CONSUMPTION,
  sid,
} from "./showcase-tenant-plan-math";
import { replayShowcaseSnapshots } from "./showcase-tenant-replay";
import type {
  ShowcaseAccount,
  ShowcaseBooking,
  ShowcaseEntry,
  ShowcaseFlow,
  ShowcaseHolding,
  ShowcaseLog,
  ShowcasePlan,
  ShowcaseRule,
  ShowcaseSnapshot,
  ShowcaseStatement,
} from "./showcase-tenant-types";

export function bookDividendsAndSale(
  holdings: readonly ShowcaseHolding[],
  push: (row: Omit<ShowcaseBooking, "id" | "owner">) => void,
  logbook: ShowcaseLog[],
): void {
  const lines = [
    {
      key: "alv",
      month: "2026-05",
      cents: cents(SHOWCASE.dividends.allianzEur),
      payee: "Allianz",
      account: "giroJan",
    },
    {
      key: "sap",
      month: "2026-05",
      cents: cents(SHOWCASE.dividends.sapEur),
      payee: "SAP",
      account: "giroLena",
    },
    {
      key: "dws",
      month: "2026-10",
      cents: cents(SHOWCASE.dividends.dwsEur),
      payee: "DWS",
      account: "giroJan",
    },
  ];
  for (const line of lines) {
    const holding = holdings.find((row) => row.key === line.key);
    if (!holding) continue;
    push({
      accountKey: line.account,
      date: `${line.month}-18`,
      payee: line.payee,
      cents: line.cents,
      flow: "income",
      category: "Dividends & Interest",
      contractKey: null,
      transferPairId: null,
    });
    logbook.push({
      id: sid(`div:${line.key}`),
      owner: holding.owner,
      accountKey: holding.accountKey,
      symbol: holding.symbol,
      name: holding.name,
      transactionType: "dividend",
      date: `${line.month}-18`,
      quantity: holding.quantity,
      price: null,
      amountCents: line.cents,
    });
  }
  const eth = holdings.find((row) => row.key === "eth");
  if (!eth) return;
  push({
    accountKey: "giroLena",
    date: "2026-04-16",
    payee: "Ethereum",
    cents: cents(SHOWCASE.ethSaleProceedsEur),
    flow: "income",
    category: "Asset Sale Proceeds",
    contractKey: null,
    transferPairId: null,
  });
  const sellPrice = eth.price * 0.92;
  const soldQty = cents(SHOWCASE.ethSaleProceedsEur) / 100 / sellPrice;
  logbook.push({
    id: sid("sell:eth"),
    owner: eth.owner,
    accountKey: eth.accountKey,
    symbol: eth.symbol,
    name: eth.name,
    transactionType: "sell",
    date: "2026-04-16",
    quantity: soldQty,
    price: sellPrice,
    amountCents: cents(SHOWCASE.ethSaleProceedsEur),
  });
}

function weightedUnits(quantity: number, weights: readonly number[]): number[] {
  const units = Math.round(quantity * 1e8);
  const sum = weights.reduce((total, weight) => total + weight, 0);
  if (!(sum > 0) || units <= 0) {
    throw new Error("Showcase crypto buy weights need a quantity");
  }
  let used = 0;
  return weights.map((weight, index) => {
    if (index === weights.length - 1) return units - used;
    const share = Math.max(0, Math.floor((units * weight) / sum));
    used += share;
    return share;
  });
}

export function bookExchangeAndXbt(
  holdings: readonly ShowcaseHolding[],
  push: (row: Omit<ShowcaseBooking, "id" | "owner">) => void,
  logbook: ShowcaseLog[],
): void {
  const exchange = holdings.find((row) => row.key === "btcExchange");
  const xbt = holdings.find((row) => row.key === "xbt");
  if (exchange) {
    const buys = SHOWCASE_CRYPTO_BUYS.btcExchange;
    if (buys.length !== 12) {
      throw new Error("Showcase BTC exchange buys must cover 12 lots");
    }
    const bookUnits = weightedUnits(
      exchange.quantity,
      buys.map((row) => row.weight),
    );
    const each = Math.floor((exchange.quantity * 10000) / 12) / 10000;
    let used = 0;
    for (let i = 0; i < 12; i += 1) {
      const cashQty =
        i === 11 ? Number((exchange.quantity - used).toFixed(8)) : each;
      used += cashQty;
      const amount = Math.round(cashQty * exchange.price * 0.9 * 100);
      const month = months()[i];
      const buy = buys[i];
      if (!month || !buy) continue;
      push({
        accountKey: "giroLena",
        date: dateOn(month, 8),
        payee: "Bitcoin",
        cents: amount,
        flow: "expense",
        category: "Account transfer",
        contractKey: null,
        transferPairId: null,
      });
      const qty = (bookUnits[i] ?? 0) / 1e8;
      const bookAmount = Math.round(qty * exchange.price * 100);
      logbook.push({
        id: sid(`buy:btc-x:${month.key}`),
        owner: exchange.owner,
        accountKey: exchange.accountKey,
        symbol: exchange.symbol,
        name: exchange.name,
        transactionType: "buy",
        date: buy.date,
        quantity: qty,
        price: qty > 0 ? bookAmount / 100 / qty : exchange.price,
        amountCents: bookAmount,
      });
    }
  }
  if (xbt) {
    const slices = [0.2, 0.25, 0.25, 0.3];
    // Cash stays on these days. The logbook dates are SHOWCASE_CRYPTO_BUYS.
    const dates = ["2026-09-08", "2026-09-22", "2026-10-06", "2026-10-20"];
    let used = 0;
    slices.forEach((slice, index) => {
      const qty =
        index === slices.length - 1
          ? Number((xbt.quantity - used).toFixed(8))
          : Number((xbt.quantity * slice).toFixed(8));
      used += qty;
      const amount = Math.round(qty * xbt.price * 0.85 * 100);
      push({
        accountKey: "giroJan",
        date: dates[index] ?? SHOWCASE_CLOCK,
        payee: "Bitcoin XBT",
        cents: amount,
        flow: "expense",
        category: "Account transfer",
        contractKey: null,
        transferPairId: null,
      });
    });
    const buys = SHOWCASE_CRYPTO_BUYS.xbt;
    const bookUnits = weightedUnits(
      xbt.quantity,
      buys.map((row) => row.weight),
    );
    buys.forEach((buy, index) => {
      const qty = (bookUnits[index] ?? 0) / 1e8;
      const amount = Math.round(qty * xbt.price * 100);
      logbook.push({
        id: sid(`buy:xbt:${index}`),
        owner: xbt.owner,
        accountKey: xbt.accountKey,
        symbol: xbt.symbol,
        name: xbt.name,
        transactionType: "buy",
        date: buy.date,
        quantity: qty,
        price: qty > 0 ? amount / 100 / qty : xbt.price,
        amountCents: amount,
      });
    });
  }
}

export function bookOpeningLots(
  holdings: readonly ShowcaseHolding[],
  logbook: ShowcaseLog[],
): void {
  for (const holding of holdings) {
    const bought = logbook
      .filter(
        (row) =>
          row.accountKey === holding.accountKey &&
          row.symbol === holding.symbol &&
          row.transactionType === "buy",
      )
      .reduce((sum, row) => sum + row.quantity, 0);
    const sold = logbook
      .filter(
        (row) =>
          row.accountKey === holding.accountKey &&
          row.symbol === holding.symbol &&
          row.transactionType === "sell",
      )
      .reduce((sum, row) => sum + row.quantity, 0);
    const openingQty = Number((holding.quantity - bought + sold).toFixed(8));
    if (openingQty <= 0.0000001) continue;
    const amount = Math.round(openingQty * holding.price * 0.82 * 100);
    const scheduled =
      holding.key === "btc"
        ? SHOWCASE_CRYPTO_BUYS.btc
        : holding.key === "eth"
          ? SHOWCASE_CRYPTO_BUYS.eth
          : null;
    const buyDate = scheduled?.[0]?.date ?? SHOWCASE_OPENING_DATE;
    if (holding.key === "eth" && !(buyDate < "2026-04-16")) {
      throw new Error("Showcase ETH buy must stay before the sale");
    }
    logbook.push({
      id: sid(`lot:${holding.key}`),
      owner: holding.owner,
      accountKey: holding.accountKey,
      symbol: holding.symbol,
      name: holding.name,
      transactionType: "buy",
      date: buyDate,
      quantity: openingQty,
      price: amount / 100 / openingQty,
      amountCents: amount,
    });
  }
}

export function signedOf(
  bookings: readonly ShowcaseBooking[],
  accountKey: string,
  monthKey?: string,
): number {
  let net = 0;
  for (const row of bookings) {
    if (row.accountKey !== accountKey) continue;
    if (monthKey && !row.date.startsWith(monthKey)) continue;
    net += row.flow === "income" ? row.cents : -row.cents;
  }
  return net;
}

export function spreadCardPayments(
  bookMonths: readonly Month[],
  payments: number,
  pair: (
    from: string,
    to: string,
    amount: number,
    date: string,
    payee: string,
  ) => void,
): void {
  if (payments <= 0) return;
  const each = Math.floor(payments / bookMonths.length);
  let used = 0;
  bookMonths.forEach((month, index) => {
    const amount = index === bookMonths.length - 1 ? payments - used : each;
    used += amount;
    pair("giroJan", "card", amount, dateOn(month, 25), "DKB Visa");
  });
}

export function flattenOperating(
  bookMonths: readonly Month[],
  accounts: readonly ShowcaseAccount[],
  bookings: readonly ShowcaseBooking[],
  push: (row: Omit<ShowcaseBooking, "id" | "owner">) => void,
): void {
  const operating = accounts.filter(
    (row) =>
      row.accountType === "bank_cash" &&
      row.key !== "notgroschen" &&
      row.key !== "urlaub" &&
      row.key !== "bauspar",
  );
  for (const month of bookMonths) {
    for (const row of operating) {
      const net = signedOf(bookings, row.key, month.key);
      if (net > 0) {
        push({
          accountKey: row.key,
          date: month.end,
          payee: "ING",
          cents: net,
          flow: "expense",
          category: "Account transfer",
          contractKey: null,
          transferPairId: sid(`sweep:${row.key}:${month.key}`),
        });
        push({
          accountKey: "notgroschen",
          date: month.end,
          payee: "ING",
          cents: net,
          flow: "income",
          category: "Account transfer",
          contractKey: null,
          transferPairId: sid(`sweep:${row.key}:${month.key}`),
        });
      } else if (net < 0) {
        // Day 1, before variable spends. A month-end fill posts after the
        // wallet already went negative (Portemonnaie −21,90 € on 2026-10-12).
        const fillDay = dateOn(month, 1);
        push({
          accountKey: "notgroschen",
          date: fillDay,
          payee: "ING",
          cents: -net,
          flow: "expense",
          category: "Account transfer",
          contractKey: null,
          transferPairId: sid(`sweep:${row.key}:${month.key}`),
        });
        push({
          accountKey: row.key,
          date: fillDay,
          payee: "ING",
          cents: -net,
          flow: "income",
          category: "Account transfer",
          contractKey: null,
          transferPairId: sid(`sweep:${row.key}:${month.key}`),
        });
      }
    }
  }
}

/** Month sweeps, Giro drift, then bookings dated after the fixed clock. */
export function closeShowcaseOperating(
  bookMonths: readonly Month[],
  accounts: readonly ShowcaseAccount[],
  bookings: readonly ShowcaseBooking[],
  push: (row: Omit<ShowcaseBooking, "id" | "owner">) => void,
  now: Date,
): void {
  flattenOperating(bookMonths, accounts, bookings, push);
  leaveGiroDrift(push);
  appendShowcaseHorizonBookings(push, now);
}

/**
 * Leave a modest surplus on the Giro accounts in October.
 * The sweep had been zeroing each month, so the year ended where it opened.
 * Jan finishes +1,240 € and Lena +380 €. The joint account keeps a small
 * drift so its year is not flat. Notgroschen pays those cents. Its opening
 * is higher by the same amount, so the cash total and the 325k identity stay.
 */
export function leaveGiroDrift(
  push: (row: Omit<ShowcaseBooking, "id" | "owner">) => void,
): void {
  const day = "2026-10-30";
  const drifts = [
    { from: "notgroschen", to: "giroJan", cents: 124_000 },
    { from: "notgroschen", to: "giroLena", cents: 38_000 },
    { from: "notgroschen", to: "joint", cents: 1_260 },
  ];
  for (const row of drifts) {
    const transferPairId = sid(`drift:${row.from}:${row.to}`);
    push({
      accountKey: row.from,
      date: day,
      payee: "ING",
      cents: row.cents,
      flow: "expense",
      category: "Account transfer",
      contractKey: null,
      transferPairId,
    });
    push({
      accountKey: row.to,
      date: day,
      payee: "ING",
      cents: row.cents,
      flow: "income",
      category: "Account transfer",
      contractKey: null,
      transferPairId,
    });
  }
}

export { appendShowcaseBudgetHorizon } from "./showcase-tenant-plan-horizon";

export function buildEntries(
  bookings: readonly ShowcaseBooking[],
): ShowcaseEntry[] {
  const groups = new Map<
    string,
    {
      owner: ShowcasePersonKey;
      year: number;
      month: number;
      category: string;
      flow: ShowcaseFlow;
      cents: number;
    }
  >();
  const contractPortion = new Map<string, number>();
  for (const row of bookings) {
    const year = Number(row.date.slice(0, 4));
    const month = Number(row.date.slice(5, 7));
    const key = `${row.owner}:${year}:${month}:${row.category}:${row.flow}`;
    const current = groups.get(key);
    if (current) current.cents += row.cents;
    else {
      groups.set(key, {
        owner: row.owner,
        year,
        month,
        category: row.category,
        flow: row.flow,
        cents: row.cents,
      });
    }
    if (row.contractKey) {
      const portionKey = `${row.owner}:${year}:${month}:${row.category}`;
      contractPortion.set(
        portionKey,
        (contractPortion.get(portionKey) ?? 0) + row.cents,
      );
    }
  }
  const variableByCat = new Map<string, number[]>();
  for (const row of groups.values()) {
    if (row.flow !== "expense" || NON_CONSUMPTION.has(row.category)) continue;
    const portion =
      contractPortion.get(
        `${row.owner}:${row.year}:${row.month}:${row.category}`,
      ) ?? 0;
    const key = `${row.owner}:${row.category}`;
    const list = variableByCat.get(key) ?? [];
    list.push(Math.max(0, row.cents - portion));
    variableByCat.set(key, list);
  }
  const entries: ShowcaseEntry[] = [];
  for (const row of groups.values()) {
    // Own-account moves are not budget lines. A rollup here shows as a
    // "Kontotransfer 0,00 €" plan row.
    if (row.category === BUDGET_ACCOUNT_TRANSFER_CATEGORY) continue;
    entries.push({
      id: sid(
        `entry:${row.owner}:${row.year}:${row.month}:${row.category}:${row.flow}`,
      ),
      owner: row.owner,
      year: row.year,
      month: row.month,
      category: row.category,
      flow: row.flow,
      entryKind: "variable",
      recurrence: "",
      plannedCents: plannedFor(row, variableByCat),
      actualCents: row.cents,
      notes: BUDGET_TRANSACTION_ROLLUP_NOTES,
    });
  }
  const fixed = new Map<string, ShowcaseEntry>();
  for (const contract of buildContracts()) {
    if (
      contract.status === "paused" ||
      NON_CONSUMPTION.has(contract.category)
    ) {
      continue;
    }
    const monthly =
      contract.cadence === "yearly"
        ? Math.round(contract.cents / 12)
        : contract.cadence === "quarterly"
          ? Math.round(contract.cents / 3)
          : contract.cents;
    for (const month of months()) {
      if (contract.key === "sky" && month.key > "2026-03") continue;
      const key = `${contract.owner}:${month.key}:${contract.category}:${contract.cadence}`;
      const existing = fixed.get(key);
      if (existing) {
        existing.plannedCents += monthly;
        continue;
      }
      fixed.set(key, {
        id: sid(`fixed:${key}`),
        owner: contract.owner,
        year: month.year,
        month: month.month,
        category: contract.category,
        flow: "expense",
        entryKind: "fixed",
        recurrence: contract.cadence,
        plannedCents: monthly,
        actualCents: 0,
        notes: null,
      });
    }
  }
  entries.push(...fixed.values());
  return entries;
}

function plannedFor(
  row: {
    owner: ShowcasePersonKey;
    category: string;
    flow: ShowcaseFlow;
    cents: number;
  },
  variableByCat: Map<string, number[]>,
): number {
  if (row.flow === "income") return row.cents;
  if (NON_CONSUMPTION.has(row.category)) return 0;
  const list = variableByCat.get(`${row.owner}:${row.category}`) ?? [];
  if (list.length === 0) return 0;
  const avg = Math.round(
    list.reduce((sum, value) => sum + value, 0) / list.length,
  );
  const factor = (SHOWCASE.overPlanCategories as readonly string[]).includes(
    row.category,
  )
    ? SHOWCASE.overPlanFactor
    : SHOWCASE.planUplift;
  return Math.round(avg * factor);
}

export function assertQtyIdentity(
  holdings: readonly ShowcaseHolding[],
  logbook: readonly ShowcaseLog[],
): void {
  for (const holding of holdings) {
    const product = Math.round(holding.quantity * holding.price * 100);
    if (product !== holding.valueCents) {
      throw new Error(`Showcase ${holding.key} price does not match value`);
    }
    const logged = logbook
      .filter(
        (row) =>
          row.accountKey === holding.accountKey &&
          row.symbol === holding.symbol,
      )
      .reduce((sum, row) => {
        if (row.transactionType === "sell") return sum - row.quantity;
        if (
          row.transactionType === "buy" ||
          row.transactionType === "opening_balance"
        ) {
          return sum + row.quantity;
        }
        return sum;
      }, 0);
    if (Math.abs(logged - holding.quantity) > 1e-4) {
      throw new Error(
        `Showcase ${holding.key} logbook qty ${logged} != ${holding.quantity}`,
      );
    }
  }
}

export function buildRules(
  bookings: readonly ShowcaseBooking[],
): ShowcaseRule[] {
  const groups = new Map<
    string,
    {
      owner: ShowcasePersonKey;
      payee: string;
      flow: ShowcaseFlow;
      category: string;
      min: number;
      max: number;
    }
  >();
  for (const row of bookings) {
    if (row.category === "Account transfer") continue;
    const key = `${row.owner}:${row.flow}:${row.payee}:${row.category}`;
    const current = groups.get(key);
    if (!current) {
      groups.set(key, {
        owner: row.owner,
        payee: row.payee,
        flow: row.flow,
        category: row.category,
        min: row.cents,
        max: row.cents,
      });
    } else {
      current.min = Math.min(current.min, row.cents);
      current.max = Math.max(current.max, row.cents);
    }
  }
  const payeeCats = new Map<string, number>();
  for (const row of groups.values()) {
    const key = `${row.owner}:${row.flow}:${row.payee}`;
    payeeCats.set(key, (payeeCats.get(key) ?? 0) + 1);
  }
  return [...groups.values()].map((row) => {
    const shared =
      (payeeCats.get(`${row.owner}:${row.flow}:${row.payee}`) ?? 0) > 1;
    return {
      id: sid(`rule:${row.owner}:${row.flow}:${row.payee}:${row.category}`),
      owner: row.owner,
      payeeContains: row.payee,
      normalizedPattern: normalizeRulePattern(row.payee),
      category: row.category,
      flow: row.flow,
      amountMinCents: shared ? row.min : null,
      amountMaxCents: shared ? row.max : null,
    };
  });
}

export function buildStatements(
  accounts: readonly ShowcaseAccount[],
  bookings: readonly ShowcaseBooking[],
): ShowcaseStatement[] {
  return accounts
    .filter(
      (row) =>
        row.accountType === "bank_cash" || row.accountType === "credit_card",
    )
    .map((row) => {
      const signed = signedOf(bookings, row.key);
      const opening =
        row.accountType === "credit_card" ? 0 : (row.openingCents ?? 0);
      const closing =
        row.accountType === "credit_card" ? signed : opening + signed;
      return {
        id: sid(`statement:${row.key}`),
        owner: row.owner,
        accountKey: row.key,
        openingCents: opening,
        closingCents: closing,
        signedCents: signed,
        txCount: bookings.filter((booking) => booking.accountKey === row.key)
          .length,
      };
    });
}

export function buildSnapshots(
  accounts: readonly ShowcaseAccount[],
  holdings: readonly ShowcaseHolding[],
  bookings: readonly ShowcaseBooking[],
  logbook: readonly ShowcaseLog[],
): ShowcaseSnapshot[] {
  // Plan-time tape: seeded walk per symbol. The seed replays again on stored closes to today.
  return replayShowcaseSnapshots({ accounts, holdings, logbook, bookings });
}

export function rateOf(bookings: readonly ShowcaseBooking[]): number {
  let income = 0;
  let consumption = 0;
  for (const row of bookings) {
    if (NON_CONSUMPTION.has(row.category)) continue;
    if (row.flow === "income") income += row.cents;
    else consumption += row.cents;
  }
  if (income <= 0) return 0;
  return (income - consumption) / income;
}

export function memberViewOf(
  accounts: readonly ShowcaseAccount[],
  holdings: readonly ShowcaseHolding[],
  bookings: readonly ShowcaseBooking[],
): ShowcasePlan["memberViews"] {
  const people: ShowcasePersonKey[] = ["jan", "lena", "mia", "paul"];
  const views = {} as ShowcasePlan["memberViews"];
  for (const person of people) {
    views[person] = {
      accounts: accounts.filter((row) => row.owner === person).length,
      bookings: bookings.filter((row) => row.owner === person).length,
      holdings: holdings.filter((row) => row.owner === person).length,
      investedCents: holdings
        .filter((row) => row.owner === person)
        .reduce((sum, row) => sum + row.valueCents, 0),
    };
  }
  return views;
}
