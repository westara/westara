import { BUDGET_ACCOUNT_TRANSFER_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";
/**
 * PASS/FAIL lines for the showcase consistency check. No database.
 * One line per rule for each member, and one line per rule for each account.
 */

import { BUDGET_TRANSACTION_ROLLUP_NOTES } from "@/lib/captain/budget/budget-rollup-shared";

import type { ShowcasePlan } from "./showcase-tenant-plan";

export const SHOWCASE_NET_WORTH_TARGET_CENTS = 32_500_000;
/** One euro. The line states this tolerance. */
export const SHOWCASE_NET_WORTH_TOLERANCE_CENTS = 100;

export type ShowcaseCheckRule =
  | "balance"
  | "running"
  | "depot"
  | "budget"
  | "networth"
  | "nonempty"
  | "marks"
  | "spend"
  | "chat"
  | "credits"
  | "import-history"
  | "budget-months"
  | "prices"
  | "wallet";

/** Giro, joint, and Tagesgeld. The credit card is excluded by account type. */
const RUNNING_BALANCE_KEYS = new Set([
  "giroJan",
  "giroLena",
  "joint",
  "notgroschen",
  "urlaub",
]);

export type ShowcaseCheckLine = {
  status: "PASS" | "FAIL";
  rule: ShowcaseCheckRule;
  member: string;
  /** Null is the member rollup. Printed as `*`. */
  account: string | null;
  detail: string;
};

export type ShowcaseCheckAccount = {
  key: string;
  owner: string;
  accountType: string;
  openingCents: number | null;
  endingCents: number | null;
  yourValueCents: number | null;
  includeInTotal: boolean;
  remainingPrincipalCents: number | null;
};

export type ShowcaseCheckBooking = {
  owner: string;
  accountKey: string;
  date: string;
  category: string;
  flow: "income" | "expense";
  cents: number;
};

export type ShowcaseCheckHolding = {
  owner: string;
  accountKey: string;
  quantity: number;
  price: number;
  valueCents: number;
};

export type ShowcaseCheckEntry = {
  owner: string;
  year: number;
  month: number;
  category: string;
  flow: "income" | "expense";
  actualCents: number;
  rollup: boolean;
};

export type ShowcaseCheckBook = {
  members: readonly { key: string }[];
  accounts: readonly ShowcaseCheckAccount[];
  bookings: readonly ShowcaseCheckBooking[];
  holdings: readonly ShowcaseCheckHolding[];
  entries: readonly ShowcaseCheckEntry[];
  netWorthTargetCents: number;
  netWorthToleranceCents: number;
};

export function formatShowcaseCheckLine(line: ShowcaseCheckLine): string {
  const account = line.account ?? "*";
  return `${line.status} ${line.rule} member=${line.member} account=${account} ${line.detail}`;
}

export function showcaseCheckBookFromPlan(
  plan: ShowcasePlan,
): ShowcaseCheckBook {
  return {
    members: plan.people.map((person) => ({ key: person.key })),
    accounts: plan.accounts.map((row) => ({
      key: row.key,
      owner: row.owner,
      accountType: row.accountType,
      openingCents: row.accountType === "credit_card" ? 0 : row.openingCents,
      endingCents: row.endingCents,
      yourValueCents: row.yourValueCents,
      includeInTotal: row.includeInTotal,
      remainingPrincipalCents: row.remainingPrincipalCents,
    })),
    bookings: plan.bookings.map((row) => ({
      owner: row.owner,
      accountKey: row.accountKey,
      date: row.date,
      category: row.category,
      flow: row.flow,
      cents: row.cents,
    })),
    holdings: plan.holdings.map((row) => ({
      owner: row.owner,
      accountKey: row.accountKey,
      quantity: row.quantity,
      price: row.price,
      valueCents: row.valueCents,
    })),
    entries: plan.entries.map((row) => ({
      owner: row.owner,
      year: row.year,
      month: row.month,
      category: row.category,
      flow: row.flow,
      actualCents: row.actualCents,
      rollup: row.notes === BUDGET_TRANSACTION_ROLLUP_NOTES,
    })),
    netWorthTargetCents: SHOWCASE_NET_WORTH_TARGET_CENTS,
    netWorthToleranceCents: SHOWCASE_NET_WORTH_TOLERANCE_CENTS,
  };
}

function signed(bookings: readonly ShowcaseCheckBooking[]): number {
  let net = 0;
  for (const row of bookings) {
    net += row.flow === "income" ? row.cents : -row.cents;
  }
  return net;
}

function isCash(account: ShowcaseCheckAccount): boolean {
  return (
    account.accountType === "bank_cash" || account.accountType === "credit_card"
  );
}

function productCents(holding: ShowcaseCheckHolding): number {
  return Math.round(holding.quantity * holding.price * 100);
}

function bucketKey(row: {
  owner: string;
  date?: string;
  year?: number;
  month?: number;
  category: string;
  flow: string;
}): string {
  const year = row.year ?? Number(row.date?.slice(0, 4));
  const month = row.month ?? Number(row.date?.slice(5, 7));
  return `${row.owner}:${year}:${month}:${row.category}:${row.flow}`;
}

function line(
  status: "PASS" | "FAIL",
  rule: ShowcaseCheckRule,
  member: string,
  account: string | null,
  detail: string,
): ShowcaseCheckLine {
  return { status, rule, member, account, detail };
}

function runningFloor(
  opening: number,
  bookings: readonly ShowcaseCheckBooking[],
): { min: number; on: string } {
  const byDay = new Map<string, number>();
  for (const row of bookings) {
    const signed = row.flow === "income" ? row.cents : -row.cents;
    byDay.set(row.date, (byDay.get(row.date) ?? 0) + signed);
  }
  let bal = opening;
  let min = bal;
  let on = "opening";
  for (const day of [...byDay.keys()].sort()) {
    bal += byDay.get(day) ?? 0;
    if (bal < min) {
      min = bal;
      on = day;
    }
  }
  return { min, on };
}

function runningAccount(
  account: ShowcaseCheckAccount,
  bookings: readonly ShowcaseCheckBooking[],
): ShowcaseCheckLine {
  if (account.accountType === "credit_card") {
    return line(
      "PASS",
      "running",
      account.owner,
      account.key,
      "credit card excluded",
    );
  }
  if (!RUNNING_BALANCE_KEYS.has(account.key)) {
    return line(
      "PASS",
      "running",
      account.owner,
      account.key,
      "not a Giro, joint, or Tagesgeld account",
    );
  }
  if (account.openingCents == null) {
    return line(
      "FAIL",
      "running",
      account.owner,
      account.key,
      "opening_cents=missing",
    );
  }
  const floor = runningFloor(account.openingCents, bookings);
  if (floor.min < 0) {
    return line(
      "FAIL",
      "running",
      account.owner,
      account.key,
      `min_cents=${floor.min} on=${floor.on}`,
    );
  }
  return line(
    "PASS",
    "running",
    account.owner,
    account.key,
    `min_cents=${floor.min}`,
  );
}

function runningMember(
  member: string,
  accounts: readonly ShowcaseCheckAccount[],
  bookings: readonly ShowcaseCheckBooking[],
): ShowcaseCheckLine {
  const tracked = accounts.filter(
    (account) =>
      account.accountType !== "credit_card" &&
      RUNNING_BALANCE_KEYS.has(account.key),
  );
  if (tracked.length === 0) {
    return line("PASS", "running", member, null, "tracked=0");
  }
  let ok = true;
  let worst = 0;
  let seen = false;
  for (const account of tracked) {
    const rows = bookings.filter((row) => row.accountKey === account.key);
    if (account.openingCents == null) {
      ok = false;
      continue;
    }
    const floor = runningFloor(account.openingCents, rows);
    if (!seen || floor.min < worst) {
      worst = floor.min;
      seen = true;
    }
    if (floor.min < 0) ok = false;
  }
  return line(
    ok ? "PASS" : "FAIL",
    "running",
    member,
    null,
    seen ? `min_cents=${worst}` : "opening_cents=missing",
  );
}

function balanceAccount(
  account: ShowcaseCheckAccount,
  bookings: readonly ShowcaseCheckBooking[],
): ShowcaseCheckLine {
  if (!isCash(account)) {
    return line(
      "PASS",
      "balance",
      account.owner,
      account.key,
      "no cash ledger",
    );
  }
  const opening = account.openingCents;
  const ending = account.endingCents;
  const net = signed(bookings);
  if (opening == null || ending == null || opening + net !== ending) {
    return line(
      "FAIL",
      "balance",
      account.owner,
      account.key,
      `opening_cents=${opening ?? "missing"} bookings_cents=${net} ending_cents=${ending ?? "missing"}`,
    );
  }
  return line(
    "PASS",
    "balance",
    account.owner,
    account.key,
    `opening_cents=${opening} bookings_cents=${net} ending_cents=${ending}`,
  );
}

function depotAccount(
  account: ShowcaseCheckAccount,
  holdings: readonly ShowcaseCheckHolding[],
): ShowcaseCheckLine {
  let value = 0;
  let product = 0;
  let drift = false;
  for (const holding of holdings) {
    const next = productCents(holding);
    value += holding.valueCents;
    product += next;
    if (next !== holding.valueCents) drift = true;
  }
  return line(
    drift ? "FAIL" : "PASS",
    "depot",
    account.owner,
    account.key,
    `value_cents=${value} product_cents=${product}`,
  );
}

function budgetAccount(
  account: ShowcaseCheckAccount,
  bookings: readonly ShowcaseCheckBooking[],
  rollup: ReadonlyMap<string, number>,
): ShowcaseCheckLine {
  let categorized = 0;
  let total = 0;
  let blank = false;
  const buckets = new Map<string, number>();
  for (const row of bookings) {
    total += row.cents;
    if (!row.category.trim()) {
      blank = true;
      continue;
    }
    categorized += row.cents;
    if (row.category === BUDGET_ACCOUNT_TRANSFER_CATEGORY) continue;
    const key = bucketKey(row);
    buckets.set(key, (buckets.get(key) ?? 0) + row.cents);
  }
  let short = false;
  for (const [key, cents] of buckets) {
    if ((rollup.get(key) ?? 0) < cents) short = true;
  }
  const status = blank || short || categorized !== total ? "FAIL" : "PASS";
  return line(
    status,
    "budget",
    account.owner,
    account.key,
    `categorized_cents=${categorized} bookings_cents=${total}`,
  );
}

function nonemptyAccount(
  account: ShowcaseCheckAccount,
  bookings: readonly ShowcaseCheckBooking[],
  holdings: readonly ShowcaseCheckHolding[],
): ShowcaseCheckLine {
  const valued =
    (account.endingCents != null && account.endingCents !== 0) ||
    (account.yourValueCents != null && account.yourValueCents !== 0) ||
    (account.remainingPrincipalCents != null &&
      account.remainingPrincipalCents !== 0);
  const filled = bookings.length > 0 || holdings.length > 0 || valued;
  return line(
    filled ? "PASS" : "FAIL",
    "nonempty",
    account.owner,
    account.key,
    filled
      ? "has bookings, holdings, or value"
      : "no bookings, holdings, or value",
  );
}

function contributionCents(
  account: ShowcaseCheckAccount,
  holdings: readonly ShowcaseCheckHolding[],
): number {
  if (isCash(account)) return account.endingCents ?? 0;
  if (account.accountType === "loan") {
    return -(account.remainingPrincipalCents ?? 0);
  }
  if (
    account.accountType === "home" ||
    account.accountType === "vehicle" ||
    account.accountType === "valuable"
  ) {
    return account.includeInTotal ? (account.yourValueCents ?? 0) : 0;
  }
  return holdings.reduce((sum, row) => sum + row.valueCents, 0);
}

export function evaluateShowcaseChecks(
  book: ShowcaseCheckBook,
): ShowcaseCheckLine[] {
  const lines: ShowcaseCheckLine[] = [];
  const rollup = new Map<string, number>();
  for (const entry of book.entries) {
    if (!entry.rollup) continue;
    const key = bucketKey(entry);
    rollup.set(key, (rollup.get(key) ?? 0) + entry.actualCents);
  }
  let household = 0;
  const contribution = new Map<string, number>();
  for (const account of book.accounts) {
    const holdings = book.holdings.filter(
      (row) => row.accountKey === account.key,
    );
    const cents = contributionCents(account, holdings);
    contribution.set(account.key, cents);
    household += cents;
  }
  const netOk =
    Math.abs(household - book.netWorthTargetCents) <=
    book.netWorthToleranceCents;
  const netDetail = `actual_cents=${household} target_cents=${book.netWorthTargetCents} tolerance_cents=${book.netWorthToleranceCents}`;

  for (const member of book.members) {
    const accounts = book.accounts.filter((row) => row.owner === member.key);
    const bookings = book.bookings.filter((row) => row.owner === member.key);
    const holdings = book.holdings.filter((row) => row.owner === member.key);
    const cash = accounts.filter(isCash);
    let cashOk = true;
    let opening = 0;
    let ending = 0;
    let net = 0;
    for (const account of cash) {
      const rows = bookings.filter((row) => row.accountKey === account.key);
      const accountNet = signed(rows);
      net += accountNet;
      if (
        account.openingCents == null ||
        account.endingCents == null ||
        account.openingCents + accountNet !== account.endingCents
      ) {
        cashOk = false;
      } else {
        opening += account.openingCents;
        ending += account.endingCents;
      }
    }
    lines.push(
      line(
        cashOk ? "PASS" : "FAIL",
        "balance",
        member.key,
        null,
        `opening_cents=${opening} bookings_cents=${net} ending_cents=${ending}`,
      ),
    );
    lines.push(runningMember(member.key, accounts, bookings));
    const product = holdings.reduce((sum, row) => sum + productCents(row), 0);
    const value = holdings.reduce((sum, row) => sum + row.valueCents, 0);
    lines.push(
      line(
        product === value ? "PASS" : "FAIL",
        "depot",
        member.key,
        null,
        `value_cents=${value} product_cents=${product}`,
      ),
    );
    const bookingBuckets = new Map<string, number>();
    let blankCategory = false;
    for (const row of bookings) {
      if (!row.category.trim()) blankCategory = true;
      // Own-account moves carry no budget rollup line.
      if (row.category === BUDGET_ACCOUNT_TRANSFER_CATEGORY) continue;
      const key = bucketKey(row);
      bookingBuckets.set(key, (bookingBuckets.get(key) ?? 0) + row.cents);
    }
    let budgetOk = !blankCategory;
    let rollupCents = 0;
    let bookingCents = 0;
    for (const [key, cents] of bookingBuckets) {
      bookingCents += cents;
      if ((rollup.get(key) ?? 0) !== cents) budgetOk = false;
    }
    for (const entry of book.entries) {
      if (!entry.rollup || entry.owner !== member.key) continue;
      rollupCents += entry.actualCents;
      const key = bucketKey(entry);
      if (!bookingBuckets.has(key) && entry.actualCents !== 0) budgetOk = false;
    }
    lines.push(
      line(
        budgetOk && rollupCents === bookingCents ? "PASS" : "FAIL",
        "budget",
        member.key,
        null,
        `rollup_cents=${rollupCents} bookings_cents=${bookingCents}`,
      ),
    );
    lines.push(
      line(netOk ? "PASS" : "FAIL", "networth", member.key, null, netDetail),
    );
    const empty = accounts.filter(
      (account) =>
        nonemptyAccount(
          account,
          bookings.filter((row) => row.accountKey === account.key),
          holdings.filter((row) => row.accountKey === account.key),
        ).status === "FAIL",
    );
    lines.push(
      line(
        accounts.length > 0 && empty.length === 0 ? "PASS" : "FAIL",
        "nonempty",
        member.key,
        null,
        `accounts=${accounts.length} empty=${empty.length}`,
      ),
    );
    for (const account of accounts) {
      const accountBookings = bookings.filter(
        (row) => row.accountKey === account.key,
      );
      const accountHoldings = holdings.filter(
        (row) => row.accountKey === account.key,
      );
      lines.push(balanceAccount(account, accountBookings));
      lines.push(runningAccount(account, accountBookings));
      lines.push(depotAccount(account, accountHoldings));
      lines.push(budgetAccount(account, accountBookings, rollup));
      lines.push(
        line(
          netOk ? "PASS" : "FAIL",
          "networth",
          member.key,
          account.key,
          `contribution_cents=${contribution.get(account.key) ?? 0} ${netDetail}`,
        ),
      );
      lines.push(nonemptyAccount(account, accountBookings, accountHoldings));
    }
  }
  return lines;
}

export type ShowcasePriceMarkInput = {
  key: string;
  owner: string;
  quantity: number;
  valueCents: number;
  /** Latest stored close. Null when the series has no bar on or before the date. */
  close: number | null;
};

function assetCents(account: ShowcaseCheckAccount): number {
  if (isCash(account)) return account.endingCents ?? 0;
  if (account.accountType === "loan") {
    return -(account.remainingPrincipalCents ?? 0);
  }
  if (
    account.accountType === "home" ||
    account.accountType === "vehicle" ||
    account.accountType === "valuable"
  ) {
    return account.includeInTotal ? (account.yourValueCents ?? 0) : 0;
  }
  return 0;
}

/**
 * One line per holding: quantity times the stored close against the value.
 * One household line: net worth at those live marks against the 325k target.
 * Both use the one-euro tolerance.
 */
export function evaluateShowcasePriceMarks(input: {
  holdings: readonly ShowcasePriceMarkInput[];
  accounts: readonly ShowcaseCheckAccount[];
  targetCents: number;
  toleranceCents: number;
}): ShowcaseCheckLine[] {
  const lines: ShowcaseCheckLine[] = [];
  let live = input.accounts.reduce(
    (sum, account) => sum + assetCents(account),
    0,
  );
  let missing = false;
  for (const holding of input.holdings) {
    if (holding.close == null || !(holding.close > 0)) {
      missing = true;
      lines.push(
        line(
          "FAIL",
          "marks",
          holding.owner,
          holding.key,
          `close=missing value_cents=${holding.valueCents} tolerance_cents=${input.toleranceCents}`,
        ),
      );
      continue;
    }
    const product = Math.round(holding.quantity * holding.close * 100);
    live += product;
    const ok = Math.abs(product - holding.valueCents) <= input.toleranceCents;
    lines.push(
      line(
        ok ? "PASS" : "FAIL",
        "marks",
        holding.owner,
        holding.key,
        `product_cents=${product} value_cents=${holding.valueCents} tolerance_cents=${input.toleranceCents}`,
      ),
    );
  }
  const netOk =
    !missing && Math.abs(live - input.targetCents) <= input.toleranceCents;
  lines.push(
    line(
      netOk ? "PASS" : "FAIL",
      "marks",
      "household",
      null,
      `live_cents=${live} target_cents=${input.targetCents} tolerance_cents=${input.toleranceCents}`,
    ),
  );
  return lines;
}
