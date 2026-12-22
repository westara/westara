/**
 * Consistency audit for the pure showcase plan. No database.
 * A tampered closing balance or a broken identity returns a violation.
 */

import { XBT_MANUAL_FOOTNOTE_KEY } from "@/lib/captain/pricing/xbt-live-shared";
import { SHOWCASE, SHOWCASE_EMAILS } from "./showcase-tenant-config";
import type { ShowcaseBooking, ShowcasePlan } from "./showcase-tenant-plan";
import {
  SHOWCASE_MAX_DAILY_JUMP_PCT,
  showcaseDailyTapeProblems,
  showcaseHouseholdDaily,
} from "./showcase-tenant-replay";
import { showcasePlanSurfaceProblems } from "./showcase-tenant-surface";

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

  if (plan.netWorthCents !== 32_500_000) fail("Net worth is not 325,000 EUR");
  if (plan.holdingsCents !== 5_500_000) fail("Holdings are not 55,000 EUR");
  if (plan.mortgageCents !== 20_000_000) fail("Mortgage is not 200,000 EUR");
  if (plan.cashAndBausparCents !== 2_120_000) {
    fail("Cash and Bauspar are not 21,200 EUR");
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
  if (plan.xbtFootnoteKey !== XBT_MANUAL_FOOTNOTE_KEY) {
    fail("XBT footnote key is missing");
  }

  const emails = plan.people.map((person) => person.email).sort();
  const expectedEmails = Object.values(SHOWCASE_EMAILS).sort();
  if (emails.join() !== expectedEmails.join()) fail("Email set drifted");
  for (const person of plan.people) {
    if (person.key === "mia" || person.key === "paul") {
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
  if (!home?.includeInTotal || home.yourValueCents !== 42_000_000) {
    fail("Home value is not in the total");
  }
  if (
    home?.linkedLoanKey !== "loan" ||
    home.illiquidMeta?.livingSpaceM2 !== 105
  ) {
    fail("Home is not linked to the mortgage");
  }
  if (loan?.remainingPrincipalCents !== 20_000_000) {
    fail("Loan principal is not 200,000 EUR");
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
  const xbt = plan.holdings.find((row) => row.key === "xbt");
  const xbtAccount = plan.accounts.find((row) => row.key === "xbtWallet");
  if (
    xbt?.symbol !== "BTCB2" ||
    xbt.price >= 5000 ||
    xbtAccount?.network !== "xbt" ||
    xbtAccount.accountType !== "btc_wallet"
  ) {
    fail("XBT wallet is not on the Blake2b book");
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
      entry.category === "Rent" &&
      entry.plannedCents !== 0
    ) {
      fail("Rent plan is counted twice");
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
    fail("Kita is not 102 EUR");
  if (power?.cents !== Math.round(SHOWCASE.electricityEur * 100)) {
    fail("Electricity is not 118 EUR");
  }
  if (ticket?.cents !== Math.round(SHOWCASE.ticketEur * 100)) {
    fail("Deutschlandticket is not 63 EUR");
  }
  const kindergeld = plan.bookings.filter(
    (row) => row.payee === "Familienkasse",
  );
  if (
    kindergeld.length !== 12 ||
    kindergeld.some(
      (row) =>
        row.cents !== 2 * Math.round(SHOWCASE.kindergeldPerChildEur * 100),
    )
  ) {
    fail("Kindergeld is not 259 EUR per child");
  }

  const miaPocket = plan.bookings.filter(
    (row) => row.accountKey === "miaGiro" && row.payee === "Taschengeld Mia",
  );
  if (
    miaPocket.length !== 12 ||
    miaPocket.some((row) => row.cents !== 2000 && row.cents !== 2500)
  ) {
    fail("Mia Taschengeld is not 20–25 EUR");
  }
  const paulBook = plan.accounts.find((row) => row.key === "paulSpar");
  const miaDepot = plan.accounts.find((row) => row.key === "depotMia");
  const paulDepot = plan.accounts.find((row) => row.key === "depotPaul");
  if (
    paulBook?.name !== "Sparbuch Paul" ||
    miaDepot == null ||
    paulDepot?.name !== "comdirect Kinderdepot"
  ) {
    fail("Child accounts are missing");
  }

  const tape = showcaseHouseholdDaily(plan.snapshots);
  const downDays = tape.filter(
    (row, i) => i > 0 && row.totalCents < (tape[i - 1]?.totalCents ?? 0),
  ).length;
  if (
    tape.length < 365 ||
    downDays < 30 ||
    !((tape.at(-1)?.totalCents ?? 0) > (tape[0]?.totalCents ?? 0))
  ) {
    fail("Net-worth tape is not a daily uptrend with down days");
  }
  for (const problem of showcaseDailyTapeProblems(
    plan.snapshots,
    SHOWCASE_MAX_DAILY_JUMP_PCT,
  )) {
    fail(problem);
  }

  for (const problem of showcasePlanSurfaceProblems(plan)) fail(problem);

  return violations;
}
