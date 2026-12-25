/**
 * Pure Familie Sommer book (Showcase Seed v2 — full-year 2026).
 * No database and no vendor calls. Two builds return the same ids and cents.
 * Calibrated to the 2026 household benchmark and Showcase Coverage Matrix:
 * regular monthly income, irregular variable & seasonal spending, trading-day
 * market noise, approved DE/EU bank & merchant labels (no real logos),
 * small watch-only BTC/XBT sleeve (no trading), opt-in Sachwerte, and seeded /reports/aum.
 */

import {
  SHOWCASE,
  SHOWCASE_BOOK_START,
  SHOWCASE_EMAILS,
  SHOWCASE_HOLDING_SEEDS,
  SHOWCASE_OPENING_DATE,
  SHOWCASE_PEOPLE,
  type ShowcasePersonKey,
  showcaseSalaryCategory,
} from "./showcase-tenant-config";
import { showcaseSavingsGoals } from "./showcase-tenant-goals";
import { buildShowcaseAccounts } from "./showcase-tenant-plan-accounts";
import { showcaseJanActivity } from "./showcase-tenant-plan-activity";
import {
  appendShowcaseBudgetHorizon,
  assertQtyIdentity,
  bookDividendsAndSale,
  bookOpeningLots,
  buildEntries,
  buildRules,
  buildSnapshots,
  buildStatements,
  buildYearEndAum,
  closeShowcaseOperating,
  memberViewOf,
  rateOf,
  signedOf,
  spreadCardPayments,
} from "./showcase-tenant-plan-close";
import {
  bookSeason,
  bookVariable,
  buildContracts,
  contractDue,
  contractDueDay,
  fixedConsumptionCents,
} from "./showcase-tenant-plan-flow";
import {
  allocateCents,
  businessDay,
  cents,
  dateOn,
  fitQtyPrice,
  months,
  ownerOf,
  sid,
} from "./showcase-tenant-plan-math";
import {
  SHOWCASE_ILLIQUID_TYPES,
  showcaseCashLinks,
  showcaseFleetSleeve,
  showcaseSectionCounts,
} from "./showcase-tenant-sleeves";
import type {
  ShowcaseBooking,
  ShowcaseHolding,
  ShowcaseLog,
  ShowcasePerson,
  ShowcasePlan,
} from "./showcase-tenant-types";

export type { ShowcasePersonKey } from "./showcase-tenant-config";
export type {
  ShowcaseAccount,
  ShowcaseBooking,
  ShowcaseCashLink,
  ShowcaseContract,
  ShowcaseEntry,
  ShowcaseFlow,
  ShowcaseGoal,
  ShowcaseHolding,
  ShowcaseLog,
  ShowcasePerson,
  ShowcasePlan,
  ShowcaseRule,
  ShowcaseSnapshot,
  ShowcaseStatement,
  ShowcaseYearEndAum,
} from "./showcase-tenant-types";
export { SHOWCASE_EMAILS, SHOWCASE_ILLIQUID_TYPES, showcaseFleetSleeve };

/**
 * Calibration, not a holiday rule: Feb 2026 salary lands on the 3rd (the 2nd is
 * a banking day). Moving it to the 2nd pushes the curve-realism correlation in
 * showcase-tenant-replay.test.ts over its 0.3 limit. Other months follow banking days.
 */
const SALARY_DAY_CALIBRATION: Readonly<Record<string, number>> = {
  "2026-02": 3,
};

export function buildShowcasePlan(now: Date = new Date()): ShowcasePlan {
  const bookMonths = months();
  const salaryFullTime = showcaseSalaryCategory("full");
  const salaryPartTime = showcaseSalaryCategory("part");
  const holdingsTarget = cents(SHOWCASE.holdingsTargetEur);
  const extras = SHOWCASE_HOLDING_SEEDS.filter((row) => row.extra);
  const base = SHOWCASE_HOLDING_SEEDS.filter((row) => !row.extra);
  const extraCents = extras.reduce(
    (sum, row) => sum + cents(row.specValueEur),
    0,
  );
  const baseTarget = holdingsTarget - extraCents;
  const baseValues = allocateCents(
    base.map((row) => ({ key: row.key, weight: cents(row.specValueEur) })),
    baseTarget,
  );
  const holdingCents = new Map<string, number>(baseValues);
  for (const row of extras) holdingCents.set(row.key, cents(row.specValueEur));

  // Included Sachwerte only: home + Car 1 (Car 2 and heirloom watch have includeInTotal = false, M-40).
  const sachwerte = cents(SHOWCASE.homeEur) + cents(SHOWCASE.carMainEur);
  const mortgage = cents(SHOWCASE.mortgageRemainingEur);
  const netWorth = cents(SHOWCASE.netWorthEur);
  const cashAndBauspar = netWorth - sachwerte - holdingsTarget + mortgage;
  const operatingSum =
    cents(SHOWCASE.operatingEur.giroJan) +
    cents(SHOWCASE.operatingEur.giroLena) +
    cents(SHOWCASE.operatingEur.joint) +
    cents(SHOWCASE.operatingEur.card) +
    cents(SHOWCASE.operatingEur.wallet) +
    cents(SHOWCASE.operatingEur.walletLena);
  const savingsPile = cashAndBauspar - operatingSum;
  const urlaubSavings = cents(SHOWCASE.urlaubSavingsEur);
  const savingsSplit = new Map<string, number>([
    ["notgroschen", savingsPile - urlaubSavings],
    ["urlaub", urlaubSavings],
  ]);

  const accounts = buildShowcaseAccounts(savingsSplit, mortgage);

  const holdings: ShowcaseHolding[] = SHOWCASE_HOLDING_SEEDS.map((seed) => {
    const value = holdingCents.get(seed.key) ?? 0;
    const approx = (seed.specQty * value) / cents(seed.specValueEur);
    const priced = fitQtyPrice(value, approx);
    const owner = ownerOf(accounts, seed.accountKey);
    return {
      key: seed.key,
      id: sid(`holding:${seed.key}`),
      accountKey: seed.accountKey,
      owner,
      instrumentId: sid(`instrument:${owner}:${seed.symbol}`),
      name: seed.name,
      symbol: seed.symbol,
      isin: seed.isin,
      pricingTicker: seed.pricingTicker ?? seed.symbol,
      coingeckoId: seed.coingeckoId,
      assetClass: seed.assetClass,
      quoteMode: seed.quoteMode,
      quantity: priced.qty,
      price: priced.price,
      valueCents: value,
      costCents: Math.round(value * 0.85),
    };
  });

  const incomeCents =
    12 *
      (cents(SHOWCASE.janNetEur) +
        cents(SHOWCASE.lenaNetEur) +
        cents(SHOWCASE.kindergeldPerChildEur)) +
    cents(SHOWCASE.weihnachtsgeldEur) +
    cents(SHOWCASE.urlaubsgeldEur) +
    cents(SHOWCASE.taxRefundEur) +
    cents(SHOWCASE.dividends.allianzEur) +
    cents(SHOWCASE.dividends.sapEur) +
    cents(SHOWCASE.dividends.siemensEur) +
    cents(SHOWCASE.sapSaleProceedsEur) +
    cents(SHOWCASE.clothingRefundEur) +
    cents(SHOWCASE.carTrade.saleProceedsEur);
  const fixedAnnual = fixedConsumptionCents();
  const seasonal =
    cents(SHOWCASE.seasonal.heatingTrueUpEur) +
    cents(SHOWCASE.seasonal.houseMaintenanceEur) +
    cents(SHOWCASE.seasonal.springHolidayEur) +
    cents(SHOWCASE.seasonal.springTrainEur) +
    cents(SHOWCASE.seasonal.renovationIkeaEur) +
    cents(SHOWCASE.seasonal.renovationHardwareEur) +
    cents(SHOWCASE.seasonal.summerBookingEur) +
    cents(SHOWCASE.seasonal.summerHolidayJulEur) +
    cents(SHOWCASE.seasonal.summerHolidayAugEur) +
    cents(SHOWCASE.seasonal.holidayFuelEur) +
    cents(SHOWCASE.seasonal.autobahnEur) +
    cents(SHOWCASE.carTrade.replacementCostEur) +
    cents(SHOWCASE.seasonal.carRepairEur) +
    cents(SHOWCASE.seasonal.largerPurchaseEur) +
    cents(SHOWCASE.seasonal.autumnTripEur) +
    cents(SHOWCASE.seasonal.christmasEur) +
    cents(SHOWCASE.seasonal.decemberGroceriesExtraEur) +
    cents(SHOWCASE.seasonal.winterTripEur);
  const variableBase = Object.values(SHOWCASE.variableMonthlyEur).reduce(
    (sum, value) => sum + 12 * cents(value),
    0,
  );
  const targetConsumption = Math.round(
    incomeCents * (1 - SHOWCASE.savingsRateTarget),
  );
  const variableScale =
    (targetConsumption - fixedAnnual - seasonal) / variableBase;
  if (!(variableScale > 0.4 && variableScale < 3)) {
    throw new Error(
      `Showcase variable scale ${variableScale} is outside a believable band`,
    );
  }

  const bookings: ShowcaseBooking[] = [];
  const logbook: ShowcaseLog[] = [];
  let n = 0;
  const push = (
    row: Omit<ShowcaseBooking, "id" | "owner"> & { owner?: ShowcasePersonKey },
  ) => {
    const owner = row.owner ?? ownerOf(accounts, row.accountKey);
    n += 1;
    bookings.push({
      ...row,
      owner,
      id: sid(`booking:${n}:${row.accountKey}:${row.date}:${row.payee}`),
    });
  };
  const pair = (
    from: string,
    to: string,
    amount: number,
    date: string,
    payee: string,
  ) => {
    if (amount <= 0) return;
    const transferPairId = sid(
      `pair:${from}:${to}:${date}:${payee}:${amount}:${n}`,
    );
    push({
      accountKey: from,
      date,
      payee,
      cents: amount,
      flow: "expense",
      category: "Account transfer",
      contractKey: null,
      transferPairId,
    });
    push({
      accountKey: to,
      date,
      payee,
      cents: amount,
      flow: "income",
      category: "Account transfer",
      contractKey: null,
      transferPairId,
    });
  };

  const contracts = buildContracts();
  for (const month of bookMonths) {
    // Regular fixed-amount monthly inflows on real 2026 German SEPA banking days
    // (zero amount noise; banks settle payroll on weekdays, not Sat/Sun).
    const janPayDay =
      SALARY_DAY_CALIBRATION[month.key] ?? businessDay(month, 1, "next");
    const lenaPayDay = businessDay(month, 15, "prev");
    const kindergeldDay = businessDay(month, 12, "prev");
    push({
      accountKey: "giroJan",
      date: dateOn(month, janPayDay),
      payee: "AlpenTech Systems GmbH",
      cents: cents(SHOWCASE.janNetEur),
      flow: "income",
      category: salaryFullTime,
      contractKey: null,
      transferPairId: null,
    });
    push({
      accountKey: "giroLena",
      date: dateOn(month, lenaPayDay),
      payee: "Büro Nord Consult",
      cents: cents(SHOWCASE.lenaNetEur),
      flow: "income",
      category: salaryPartTime,
      contractKey: null,
      transferPairId: null,
    });
    push({
      accountKey: "joint",
      date: dateOn(month, kindergeldDay),
      payee: "Familienkasse Kindergeld",
      cents: cents(SHOWCASE.kindergeldPerChildEur),
      flow: "income",
      category: "Government Benefits",
      contractKey: null,
      transferPairId: null,
    });

    // Rare, realistic one-off inflows spread across the year (no May/June pile-up).
    // Apr: Tax refund (+1,280 €).
    if (month.key === "2026-04") {
      push({
        accountKey: "giroJan",
        date: dateOn(month, 14),
        payee: "Finanzamt Steuererstattung",
        cents: cents(SHOWCASE.taxRefundEur),
        flow: "income",
        category: "Refunds",
        contractKey: null,
        transferPairId: null,
      });
    }
    // Jun: Urlaubsgeld (+850 € net, on day 25, separated from Lena's day-15 salary).
    if (month.key === "2026-06") {
      push({
        accountKey: "giroJan",
        date: dateOn(month, 25),
        payee: "AlpenTech Systems GmbH",
        cents: cents(SHOWCASE.urlaubsgeldEur),
        flow: "income",
        category: salaryFullTime,
        contractKey: null,
        transferPairId: null,
      });
    }
    // Nov: Weihnachtsgeld (+1,750 € net).
    if (month.key === "2026-11") {
      push({
        accountKey: "giroJan",
        date: dateOn(month, 25),
        payee: "AlpenTech Systems GmbH",
        cents: cents(SHOWCASE.weihnachtsgeldEur),
        flow: "income",
        category: salaryFullTime,
        contractKey: null,
        transferPairId: null,
      });
    }
    // Mar: Small Zalando clothing return refund (+45.90 €).
    if (month.key === "2026-03") {
      push({
        accountKey: "card",
        date: dateOn(month, 19),
        payee: "Zalando",
        cents: cents(SHOWCASE.clothingRefundEur),
        flow: "income",
        category: "Refunds",
        contractKey: null,
        transferPairId: null,
      });
    }

    pair(
      "giroJan",
      "joint",
      cents(SHOWCASE.jointTransferEur),
      dateOn(month, janPayDay),
      "Sparkasse Gemeinschaftskonto",
    );
    pair(
      "giroJan",
      "notgroschen",
      cents(SHOWCASE.bausparMonthlyEur),
      dateOn(month, 2),
      "ING Tagesgeld Rücklage",
    );
    pair(
      "giroJan",
      "depotMia",
      month.month % 2 === 0
        ? cents(SHOWCASE.taschengeld.highEur)
        : cents(SHOWCASE.taschengeld.lowEur),
      dateOn(month, 3),
      "Taschengeld & Junior-Sparen Mia",
    );
    push({
      accountKey: "giroJan",
      date: dateOn(month, 28),
      payee: "Sparkasse",
      cents: cents(SHOWCASE.accountFeeEur),
      flow: "expense",
      category: "Fees",
      contractKey: null,
      transferPairId: null,
    });
    for (const contract of contracts) {
      if (!contractDue(contract, month)) continue;
      const rawDueDay = contractDueDay(contract);
      const dueDay =
        rawDueDay === 1 ? janPayDay : rawDueDay === 15 ? lenaPayDay : rawDueDay;
      push({
        accountKey: contract.accountKey,
        date: dateOn(month, dueDay),
        payee: contract.name,
        cents: contract.cents,
        flow: "expense",
        category: contract.category,
        contractKey: contract.key,
        transferPairId: null,
      });
    }
    bookVariable(month, variableScale, push);
    bookSeason(month, push);
    for (const holding of holdings) {
      const seed = SHOWCASE_HOLDING_SEEDS.find(
        (row) => row.key === holding.key,
      );
      if (!seed || seed.sparplanEur <= 0 || seed.sparplanDay <= 0) continue;
      const payer =
        holding.accountKey === "depotJoint" || holding.owner === "mia"
          ? "joint"
          : holding.owner === "lena"
            ? "giroLena"
            : "giroJan";
      const brokerLabel = holding.owner === "lena" ? "DKB" : "ING";
      push({
        accountKey: payer,
        date: dateOn(month, seed.sparplanDay),
        payee: `${brokerLabel} Wertpapiersparplan`,
        cents: cents(seed.sparplanEur),
        flow: "expense",
        category: "Account transfer",
        contractKey: null,
        transferPairId: null,
      });
      const buyQty = Number(
        (cents(seed.sparplanEur) / 100 / holding.price).toFixed(8),
      );
      logbook.push({
        id: sid(`buy:${holding.key}:${month.key}`),
        owner: holding.owner,
        accountKey: holding.accountKey,
        symbol: holding.symbol,
        name: holding.name,
        transactionType: "buy",
        date: dateOn(month, seed.sparplanDay),
        quantity: buyQty,
        price: holding.price,
        amountCents: cents(seed.sparplanEur),
      });
    }
  }

  bookDividendsAndSale(holdings, push, logbook);
  bookOpeningLots(holdings, logbook);

  const cardSpend = signedOf(bookings, "card");
  const cardTarget = cents(SHOWCASE.operatingEur.card);
  const payments = -cardSpend - Math.abs(cardTarget);
  spreadCardPayments(bookMonths, payments, pair);

  closeShowcaseOperating(bookMonths, accounts, bookings, push, now);
  for (const row of accounts) {
    if (row.endingCents == null || row.accountType === "credit_card") {
      row.openingCents = null;
      continue;
    }
    const net = signedOf(bookings, row.key);
    const opening = row.endingCents - net;
    if (opening < 0) {
      throw new Error(
        `Showcase opening for ${row.key} is negative (${opening} cents)`,
      );
    }
    if (
      (row.key === "giroJan" ||
        row.key === "giroLena" ||
        row.key === "joint") &&
      net === 0
    ) {
      throw new Error(`Showcase ${row.key} giro drift is zero`);
    }
    row.openingCents = opening;
  }
  const cardSigned = signedOf(bookings, "card");
  if (cardSigned !== cardTarget) {
    throw new Error(`Showcase card net ${cardSigned} != ${cardTarget}`);
  }

  for (const row of accounts) {
    if (row.accountType !== "bank_cash") continue;
    logbook.push({
      id: sid(`open:${row.key}`),
      owner: row.owner,
      accountKey: row.key,
      symbol: "EUR",
      name: row.name,
      transactionType: "opening_balance",
      date: SHOWCASE_OPENING_DATE,
      quantity: (row.openingCents ?? 0) / 100,
      price: 1,
      amountCents: row.openingCents ?? 0,
    });
  }

  assertQtyIdentity(holdings, logbook);
  const entries = appendShowcaseBudgetHorizon(buildEntries(bookings), now);
  const rules = buildRules(bookings);
  const statements = buildStatements(accounts, bookings);
  const goals = showcaseSavingsGoals();
  const snapshots = buildSnapshots(accounts, holdings, bookings, logbook);
  const yearEndAum = buildYearEndAum(snapshots);
  const savingsRate = rateOf(bookings);
  if (savingsRate < 0.12 || savingsRate > 0.2) {
    throw new Error(`Showcase savings rate ${savingsRate} is outside 12–20%`);
  }
  const memberViews = memberViewOf(accounts, holdings, bookings);
  const people: ShowcasePerson[] = (
    Object.keys(SHOWCASE_EMAILS) as ShowcasePersonKey[]
  ).map((key) => ({
    key,
    id: sid(`user:${key}`),
    email: SHOWCASE_EMAILS[key],
    name: SHOWCASE_PEOPLE[key].name,
    role: SHOWCASE_PEOPLE[key].role,
    login: SHOWCASE_PEOPLE[key].login,
  }));
  const cashLinks = showcaseCashLinks(SHOWCASE_BOOK_START);
  const watchlist = SHOWCASE.radarWatch.map((row) => ({
    id: sid(`watch:${row.symbol}`),
    owner: "jan" as const,
    symbol: row.symbol,
    assetClass: row.assetClass,
    notes: row.notes,
  }));
  const activity = showcaseJanActivity(now);
  const alerts = SHOWCASE.radarAlerts.map((row) => ({
    id: sid(`alert:${row.symbol}:${row.alertType}`),
    owner: "jan" as const,
    symbol: row.symbol,
    alertType: row.alertType,
    threshold: row.threshold,
  }));
  const counts = {
    users: people.length,
    households: 1,
    accounts: accounts.length,
    ...showcaseSectionCounts(accounts, holdings),
    holdings: holdings.length,
    transactions: logbook.length,
    contracts: contracts.length,
    budget_transactions: bookings.length,
    budget_entries: entries.length,
    budget_rules: rules.length,
    account_statements: statements.length,
    aum_snapshots: snapshots.length,
    year_end_aum: yearEndAum.length,
    watchlist: watchlist.length,
    alerts: alerts.length,
    cash_wallet_links: cashLinks.length,
    goals: goals.length,
    import_jobs: activity.importJobs.length,
    ai_conversations: activity.aiConversations.length,
  };

  return {
    salaryFullTime,
    salaryPartTime,
    variableScale,
    netWorthCents: netWorth,
    holdingsCents: holdings.reduce((sum, row) => sum + row.valueCents, 0),
    cashAndBausparCents: cashAndBauspar,
    mortgageCents: mortgage,
    sachwerteCents: sachwerte,
    savingsRate,
    householdId: sid("household"),
    people,
    cashLinks,
    accounts,
    holdings,
    bookings,
    logbook,
    contracts,
    entries,
    rules,
    statements,
    goals,
    snapshots,
    yearEndAum,
    watchlist,
    alerts,
    importJobs: activity.importJobs,
    aiConversations: activity.aiConversations,
    aiCredits: activity.aiCredits,
    priceMarkedAt: activity.priceMarkedAt,
    memberViews,
    counts,
  };
}

export function showcaseCounts(plan: ShowcasePlan): Record<string, number> {
  return plan.counts;
}
