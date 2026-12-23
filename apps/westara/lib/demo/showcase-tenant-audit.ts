/**
 * Consistency & realism audit for the pure showcase plan (v2). No database.
 * Enforces net-worth identity, legal brand policy (2026-12-23: approved
 * DE/EU banks & merchants as plain labels only, no "partner"/"official", no
 * crypto exchanges/trading), watch-only BTC/XBT sleeve bounds, and automated
 * curve realism (regular income, irregular spending, low month-to-month
 * correlation, bounded daily jumps).
 */

import { SHOWCASE, SHOWCASE_EMAILS } from "./showcase-tenant-config";
import type { ShowcaseBooking, ShowcasePlan } from "./showcase-tenant-plan";
import {
  SHOWCASE_MAX_DAILY_JUMP_PCT,
  showcaseCurveRealismProblems,
  showcaseDailyTapeProblems,
  showcaseHouseholdDaily,
} from "./showcase-tenant-replay";
import { showcasePlanSurfaceProblems } from "./showcase-tenant-surface";

/**
 * Forbidden wording & unapproved crypto-exchange labels in Showcase (brand policy
 * policy 2026-12-23): no implied partnership/official status, no crypto trading
 * venues or altcoins.
 */
export const SHOWCASE_FORBIDDEN_BRAND_PATTERNS: readonly RegExp[] = [
  /\bpartner\b/i,
  /\bofficial\b/i,
  /\boffiziell/i,
  /\bcertified\b/i,
  /trusted by/i,
  /\bBinance\b/i,
  /\bCoinbase\b/i,
  /\bKraken\b/i,
  /\bBitpanda\b/i,
  /\bEthereum\b/i,
  /\bETH\b/,
];

function signed(
  bookings: readonly ShowcaseBooking[],
  accountKey: string,
): number {
  let net = 0;
  for (const row of bookings) {
    if (row.accountKey !== accountKey) continue;
    net += row.flow === "income" ? row.cents : -row.cents;
  }
  return net;
}

export function auditShowcasePlan(plan: ShowcasePlan): string[] {
  const violations: string[] = [];
  const fail = (message: string) => violations.push(message);

  if (plan.netWorthCents !== 20_600_000) fail("Net worth is not 206,000 EUR");
  if (plan.holdingsCents !== 5_000_000) fail("Holdings are not 50,000 EUR");
  if (plan.mortgageCents !== 27_200_000) fail("Mortgage is not 272,000 EUR");
  if (plan.cashAndBausparCents !== 2_650_000) {
    fail("Cash and Bauspar are not 26,500 EUR");
  }
  if (
    plan.cashAndBausparCents +
      plan.holdingsCents +
      plan.sachwerteCents -
      plan.mortgageCents !==
    plan.netWorthCents
  ) {
    fail("Net worth identity does not add up");
  }
  if (plan.savingsRate < 0.12 || plan.savingsRate > 0.2) {
    fail(`Savings rate ${plan.savingsRate} is outside 12–20%`);
  }
  if (plan.contracts.length !== 18) fail("Contract count is not 18");

  const emails = plan.people.map((person) => person.email).sort();
  const expectedEmails = Object.values(SHOWCASE_EMAILS).sort();
  if (emails.join() !== expectedEmails.join()) fail("Email set drifted");
  for (const person of plan.people) {
    if (person.key === "mia") {
      if (person.login || person.role !== "viewer") {
        fail(`${person.name} must be a viewer without a login`);
      }
    }
    const view = plan.memberViews[person.key];
    if (view.accounts < 1 || view.bookings < 1 || view.holdings < 1) {
      fail(`${person.name} view is empty`);
    }
  }

  const home = plan.accounts.find((row) => row.key === "home");
  const loan = plan.accounts.find((row) => row.key === "loan");
  if (!home?.includeInTotal || home.yourValueCents !== 38_500_000) {
    fail("Home value is not in the total");
  }
  if (
    home?.linkedLoanKey !== "loan" ||
    home.illiquidMeta?.livingSpaceM2 !== 95
  ) {
    fail("Home is not linked to the mortgage");
  }
  if (loan?.remainingPrincipalCents !== 27_200_000) {
    fail("Loan principal is not 252,000 EUR");
  }
  const vehicles = plan.accounts.filter((row) => row.accountType === "vehicle");
  const includedVehicles = vehicles.filter((row) => row.includeInTotal);
  const excludedVehicles = vehicles.filter((row) => !row.includeInTotal);
  if (includedVehicles.length !== 1 || excludedVehicles.length !== 1) {
    fail("Vehicles must have 1 included (Car 1) and 1 opt-in excluded (Car 2)");
  }
  const valuables = plan.accounts.filter(
    (row) => row.accountType === "valuable",
  );
  if (valuables.length !== 1 || valuables.some((row) => row.includeInTotal)) {
    fail(
      "Valuable heirloom must exist and stay opt-in excluded (includeInTotal = false)",
    );
  }

  // Watch-only BTC/XBT sleeve allowed; no crypto exchanges or crypto trading.
  if (plan.accounts.some((row) => row.accountType === "btc_exchange")) {
    fail("Showcase must not have a crypto exchange account");
  }
  const btcHoldings = plan.holdings.filter(
    (row) => row.assetClass === "bitcoin",
  );
  const btcTotalCents = btcHoldings.reduce(
    (sum, row) => sum + row.valueCents,
    0,
  );
  if (btcTotalCents <= 0 || btcTotalCents > 250_000) {
    fail(
      `Watch-only BTC/XBT sleeve (${btcTotalCents} cents) must be small (1..2,500 EUR)`,
    );
  }
  if (
    plan.logbook.some(
      (row) =>
        (row.symbol === "BTC" || row.symbol === "BTCB2") &&
        row.transactionType === "sell",
    )
  ) {
    fail("Watch-only BTC/XBT sleeve must have no trading/sells");
  }

  // Legal policy check: no forbidden wording or unapproved crypto venues.
  const visibleLabels: string[] = [
    ...plan.accounts.flatMap((row) => [row.name, row.institutionName ?? ""]),
    ...plan.contracts.map((row) => row.name),
    ...plan.bookings.map((row) => row.payee),
    ...plan.goals.map((row) => row.name),
    ...plan.importJobs.map((row) => row.filename),
    ...plan.alerts.map((row) => row.symbol),
  ];
  for (const label of visibleLabels) {
    for (const pattern of SHOWCASE_FORBIDDEN_BRAND_PATTERNS) {
      if (pattern.test(label)) {
        fail(`Showcase contains forbidden label: ${label}`);
        break;
      }
    }
  }

  let cashAndCard = 0;
  for (const row of plan.accounts) {
    const net = signed(plan.bookings, row.key);
    if (row.accountType === "bank_cash") {
      if (row.openingCents == null || row.endingCents == null) {
        fail(`${row.key} is missing a cash balance`);
        continue;
      }
      if (row.openingCents < 0) fail(`${row.key} opening is negative`);
      if (row.openingCents + net !== row.endingCents) {
        fail(`${row.key} opening plus bookings is not the ending balance`);
      }
      cashAndCard += row.endingCents;
    }
    if (row.accountType === "credit_card") {
      if (net !== row.endingCents)
        fail("Card net is not the statement balance");
      cashAndCard += row.endingCents ?? 0;
    }
  }
  if (cashAndCard !== plan.cashAndBausparCents) {
    fail("Account endings do not sum to the cash plug");
  }

  const notgroschen = plan.accounts.find((row) => row.key === "notgroschen");
  if (
    notgroschen?.openingCents == null ||
    notgroschen.endingCents == null ||
    notgroschen.endingCents <= notgroschen.openingCents
  ) {
    fail("Notgroschen does not rise");
  }

  for (const holding of plan.holdings) {
    if (
      Math.round(holding.quantity * holding.price * 100) !== holding.valueCents
    ) {
      fail(`${holding.key} quantity times price is not the value`);
    }
  }

  // Year-end AUM (/reports/aum) rows must be populated and consistent.
  if (plan.yearEndAum.length < 5) {
    fail("Year-end AUM has fewer than 5 annual rows (2022-2026)");
  }
  for (const row of plan.yearEndAum) {
    if (row.stocksCents + row.btcCents + row.cashCents !== row.totalAumCents) {
      fail(`Year-end AUM ${row.year} stocks + btc + cash != total`);
    }
  }

  const byBucket = new Map<string, number>();
  for (const row of plan.bookings) {
    const key = `${row.owner}:${row.date.slice(0, 7)}:${row.category}:${row.flow}`;
    byBucket.set(key, (byBucket.get(key) ?? 0) + row.cents);
  }
  for (const entry of plan.entries) {
    if (entry.notes == null) continue;
    const key = `${entry.owner}:${entry.year}-${String(entry.month).padStart(2, "0")}:${entry.category}:${entry.flow}`;
    if ((byBucket.get(key) ?? 0) !== entry.actualCents) {
      fail(`Rollup ${key} does not match bookings`);
      break;
    }
    if (
      entry.entryKind === "variable" &&
      entry.category === "Debt Repayment" &&
      entry.plannedCents !== 0
    ) {
      fail("Debt Repayment plan is counted twice");
      break;
    }
  }

  for (const statement of plan.statements) {
    const account = plan.accounts.find(
      (row) => row.key === statement.accountKey,
    );
    if (!account) {
      fail(`Statement ${statement.accountKey} has no account`);
      continue;
    }
    const net = signed(plan.bookings, account.key);
    if (statement.signedCents !== net) {
      fail(`${account.key} statement sum drifted`);
    }
    if (account.accountType === "credit_card") {
      if (statement.openingCents !== 0 || statement.closingCents !== net) {
        fail("Card statement is not balanced");
      }
    } else if (statement.closingCents !== statement.openingCents + net) {
      fail(`${account.key} statement does not balance`);
    }
  }

  const kita = plan.contracts.find((row) => row.key === "kita");
  const power = plan.contracts.find((row) => row.key === "power");
  const ticket = plan.contracts.find((row) => row.key === "ticket");
  if (kita?.cents !== Math.round(SHOWCASE.kitaEur * 100))
    fail("Kita is not 185 EUR");
  if (power?.cents !== Math.round(SHOWCASE.electricityEur * 100)) {
    fail("Electricity is not 108 EUR");
  }
  if (ticket?.cents !== Math.round(SHOWCASE.ticketEur * 100)) {
    fail("Deutschlandticket is not 63 EUR");
  }
  const kindergeld = plan.bookings.filter(
    (row) => row.payee === "Familienkasse Kindergeld",
  );
  if (
    kindergeld.length !== 12 ||
    kindergeld.some(
      (row) => row.cents !== Math.round(SHOWCASE.kindergeldPerChildEur * 100),
    )
  ) {
    fail("Kindergeld is not 259 EUR for 1 child");
  }

  const tape = showcaseHouseholdDaily(plan.snapshots);
  if (tape.length < 365) fail("Daily net-worth tape has fewer than 365 days");
  const lastDay = tape.at(-1);
  if (lastDay?.totalCents !== plan.cashAndBausparCents + plan.holdingsCents) {
    fail("Last snapshot does not equal cash plus holdings");
  }
  for (const problem of showcaseDailyTapeProblems(
    plan.snapshots,
    SHOWCASE_MAX_DAILY_JUMP_PCT,
  )) {
    fail(problem);
  }
  for (const problem of showcaseCurveRealismProblems(plan)) {
    fail(problem);
  }
  for (const problem of showcasePlanSurfaceProblems(plan)) {
    fail(problem);
  }
  return violations;
}
