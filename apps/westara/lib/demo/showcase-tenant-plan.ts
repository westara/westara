/**
 * Pure Familie Sommer book. No database and no vendor calls.
 * Two builds return the same ids and the same cent amounts.
 */

import { XBT_MANUAL_FOOTNOTE_KEY } from "@/lib/captain/pricing/xbt-live-shared";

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
import { showcaseIbanForStorage } from "./showcase-tenant-iban";
import { showcaseJanActivity } from "./showcase-tenant-plan-activity";
import {
  appendShowcaseBudgetHorizon,
  assertQtyIdentity,
  bookDividendsAndSale,
  bookExchangeAndXbt,
  bookOpeningLots,
  buildEntries,
  buildRules,
  buildSnapshots,
  buildStatements,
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
  fixedConsumptionCents,
} from "./showcase-tenant-plan-flow";
import {
  allocateCents,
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
  ShowcaseAccount,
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
} from "./showcase-tenant-types";
export { SHOWCASE_EMAILS, SHOWCASE_ILLIQUID_TYPES, showcaseFleetSleeve };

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

  const sachwerte =
    cents(SHOWCASE.homeEur) +
    cents(SHOWCASE.touranEur) +
    cents(SHOWCASE.ebikeEur) +
    cents(SHOWCASE.goldEur);
  const mortgage = cents(SHOWCASE.mortgageRemainingEur);
  const netWorth = cents(SHOWCASE.netWorthEur);
  const cashAndBauspar = netWorth - sachwerte - holdingsTarget + mortgage;
  const operatingSum =
    cents(SHOWCASE.operatingEur.giroJan) +
    cents(SHOWCASE.operatingEur.giroLena) +
    cents(SHOWCASE.operatingEur.joint) +
    cents(SHOWCASE.operatingEur.card) +
    cents(SHOWCASE.operatingEur.wallet) +
    cents(SHOWCASE.operatingEur.walletLena) +
    cents(SHOWCASE.operatingEur.mia) +
    cents(SHOWCASE.operatingEur.paul);
  const savingsPile = cashAndBauspar - operatingSum;
  const savingsSplit = allocateCents(
    [
      { key: "notgroschen", weight: SHOWCASE.savingsWeights.notgroschen },
      { key: "urlaub", weight: SHOWCASE.savingsWeights.urlaub },
      { key: "bauspar", weight: SHOWCASE.savingsWeights.bauspar },
    ],
    savingsPile,
  );

  const iban = (
    blz: string,
    account10: string,
  ): { last4: string; full: string } => {
    const stored = showcaseIbanForStorage(blz, account10);
    return { last4: stored.ibanLast4, full: stored.full };
  };
  const sparkasse = (account10: string) =>
    iban(SHOWCASE.blz.sparkasseNuernberg, account10);
  const ing = (account10: string) => iban(SHOWCASE.blz.ing, account10);
  const dkb = (account10: string) => iban(SHOWCASE.blz.dkb, account10);
  const giroJanIban = sparkasse(SHOWCASE.accountNumbers.giroJan);
  const giroLenaIban = ing(SHOWCASE.accountNumbers.giroLena);
  const jointIban = dkb(SHOWCASE.accountNumbers.joint);
  const notgroschenIban = ing(SHOWCASE.accountNumbers.notgroschen);
  const miaIban = sparkasse(SHOWCASE.accountNumbers.mia);
  const paulIban = sparkasse(SHOWCASE.accountNumbers.paul);

  const accounts: ShowcaseAccount[] = [
    account(
      "giroJan",
      "jan",
      "Girokonto Jan",
      "bank_cash",
      "mine",
      "Jan Sommer",
      "Sparkasse Nürnberg",
      null,
      giroJanIban,
      false,
      false,
      cents(SHOWCASE.operatingEur.giroJan),
      1,
    ),
    account(
      "giroLena",
      "lena",
      "Girokonto Lena",
      "bank_cash",
      "mine",
      "Lena Sommer",
      "ING",
      null,
      giroLenaIban,
      false,
      false,
      cents(SHOWCASE.operatingEur.giroLena),
      2,
    ),
    account(
      "joint",
      "jan",
      "Gemeinschaftskonto Haushalt",
      "bank_cash",
      "joint",
      "Familie Sommer",
      "DKB",
      null,
      jointIban,
      false,
      false,
      cents(SHOWCASE.operatingEur.joint),
      3,
    ),
    account(
      "notgroschen",
      "jan",
      "Tagesgeld Notgroschen",
      "bank_cash",
      "joint",
      "Familie Sommer",
      "ING",
      null,
      notgroschenIban,
      true,
      false,
      savingsSplit.get("notgroschen") ?? 0,
      4,
    ),
    account(
      "urlaub",
      "lena",
      "Tagesgeld Urlaub & Auto",
      "bank_cash",
      "mine",
      "Lena Sommer",
      "Trade Republic",
      null,
      null,
      true,
      false,
      savingsSplit.get("urlaub") ?? 0,
      5,
    ),
    account(
      "card",
      "jan",
      "Kreditkarte DKB Visa",
      "credit_card",
      "joint",
      "Familie Sommer",
      "DKB",
      null,
      null,
      false,
      false,
      cents(SHOWCASE.operatingEur.card),
      6,
    ),
    account(
      "wallet",
      "jan",
      "Portemonnaie Jan",
      "bank_cash",
      "mine",
      "Jan Sommer",
      null,
      null,
      null,
      false,
      true,
      cents(SHOWCASE.operatingEur.wallet),
      7,
    ),
    account(
      "walletLena",
      "lena",
      "Portemonnaie Lena",
      "bank_cash",
      "mine",
      "Lena Sommer",
      null,
      null,
      null,
      false,
      true,
      cents(SHOWCASE.operatingEur.walletLena),
      8,
    ),
    account(
      "bauspar",
      "jan",
      "Bausparvertrag",
      "bank_cash",
      "joint",
      "Familie Sommer",
      "Schwäbisch Hall",
      null,
      null,
      true,
      false,
      savingsSplit.get("bauspar") ?? 0,
      8,
    ),
    account(
      "miaGiro",
      "mia",
      "Jugendkonto Mia",
      "bank_cash",
      "mine",
      "Mia Sommer",
      "Sparkasse Nürnberg",
      null,
      miaIban,
      false,
      false,
      cents(SHOWCASE.operatingEur.mia),
      9,
    ),
    account(
      "paulSpar",
      "paul",
      "Sparbuch Paul",
      "bank_cash",
      "mine",
      "Paul Sommer",
      "Sparkasse Nürnberg",
      null,
      paulIban,
      true,
      false,
      cents(SHOWCASE.operatingEur.paul),
      10,
    ),
    account(
      "depotJan",
      "jan",
      "ING Depot Jan",
      "bank_portfolio",
      "mine",
      "Jan Sommer",
      "ING",
      null,
      null,
      false,
      false,
      null,
      11,
    ),
    account(
      "depotLena",
      "lena",
      "Trade Republic Lena",
      "bank_portfolio",
      "mine",
      "Lena Sommer",
      "Trade Republic",
      null,
      null,
      false,
      false,
      null,
      12,
    ),
    account(
      "depotJoint",
      "jan",
      "Gemeinschaftsdepot",
      "bank_portfolio",
      "joint",
      "Familie Sommer",
      "ING",
      null,
      null,
      false,
      false,
      null,
      13,
    ),
    account(
      "depotMia",
      "mia",
      "Juniordepot Mia",
      "bank_portfolio",
      "mine",
      "Mia Sommer",
      "comdirect",
      null,
      null,
      false,
      false,
      null,
      14,
    ),
    account(
      "depotPaul",
      "paul",
      "comdirect Kinderdepot",
      "bank_portfolio",
      "mine",
      "Paul Sommer",
      "comdirect",
      null,
      null,
      false,
      false,
      null,
      15,
    ),
    account(
      "btcWallet",
      "jan",
      "Bitcoin BTC Wallet",
      "btc_wallet",
      "mine",
      "Jan Sommer",
      null,
      "bitcoin",
      null,
      false,
      false,
      null,
      16,
    ),
    account(
      "btcExchange",
      "lena",
      "Bitcoin Börse",
      "btc_exchange",
      "mine",
      "Lena Sommer",
      "Trade Republic",
      null,
      null,
      false,
      false,
      null,
      17,
    ),
    account(
      "xbtWallet",
      "jan",
      "Bitcoin XBT Wallet",
      "btc_wallet",
      "mine",
      "Jan Sommer",
      null,
      "xbt",
      null,
      false,
      false,
      null,
      18,
    ),
    account(
      "loan",
      "jan",
      "Baufinanzierung Sparkasse",
      "loan",
      "joint",
      "Familie Sommer",
      "Sparkasse Nürnberg",
      null,
      null,
      false,
      false,
      null,
      19,
    ),
    account(
      "home",
      "jan",
      "Eigentumswohnung Fürth",
      "home",
      "joint",
      "Familie Sommer",
      null,
      null,
      null,
      false,
      false,
      null,
      20,
    ),
    account(
      "touran",
      "jan",
      "VW Touran 2021",
      "vehicle",
      "joint",
      "Familie Sommer",
      "Volkswagen",
      null,
      null,
      false,
      false,
      null,
      21,
    ),
    account(
      "ebike",
      "lena",
      "E-Bike Cube",
      "vehicle",
      "mine",
      "Lena Sommer",
      "Cube",
      null,
      null,
      false,
      false,
      null,
      22,
    ),
    account(
      "gold",
      "jan",
      "Goldbarren",
      "valuable",
      "joint",
      "Familie Sommer",
      null,
      null,
      null,
      false,
      false,
      null,
      23,
    ),
  ];
  // Sort order follows the list above, so no two accounts share a slot.
  accounts.forEach((row, index) => {
    row.sortOrder = index + 1;
  });
  const home = accounts.find((row) => row.key === "home");
  const loan = accounts.find((row) => row.key === "loan");
  if (!home || !loan) throw new Error("Showcase home or loan missing");
  home.includeInTotal = true;
  home.yourValueCents = cents(SHOWCASE.homeEur);
  home.linkedLoanKey = "loan";
  home.illiquidMeta = { livingSpaceM2: SHOWCASE.homeM2 };
  loan.remainingPrincipalCents = mortgage;
  const touran = accounts.find((row) => row.key === "touran");
  const ebike = accounts.find((row) => row.key === "ebike");
  const gold = accounts.find((row) => row.key === "gold");
  if (!touran || !ebike || !gold) throw new Error("Showcase Sachwert missing");
  touran.includeInTotal = true;
  touran.yourValueCents = cents(SHOWCASE.touranEur);
  ebike.includeInTotal = true;
  ebike.yourValueCents = cents(SHOWCASE.ebikeEur);
  gold.includeInTotal = true;
  gold.yourValueCents = cents(SHOWCASE.goldEur);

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
      // Cent-exact stand-in. The seed replaces qty, price, and cost from stored closes.
      costCents: Math.round(value * 0.82),
    };
  });

  const incomeCents =
    12 *
      (cents(SHOWCASE.janNetEur) +
        cents(SHOWCASE.lenaNetEur) +
        2 * cents(SHOWCASE.kindergeldPerChildEur)) +
    cents(SHOWCASE.janNetEur * SHOWCASE.weihnachtsgeldFactor) +
    cents(SHOWCASE.taxRefundEur) +
    cents(SHOWCASE.dividends.allianzEur) +
    cents(SHOWCASE.dividends.sapEur) +
    cents(SHOWCASE.dividends.dwsEur) +
    cents(SHOWCASE.ethSaleProceedsEur) +
    cents(SHOWCASE.zalandoRefundEur);
  const fixedAnnual = fixedConsumptionCents();
  const seasonal =
    cents(SHOWCASE.seasonal.bookingEur) +
    cents(SHOWCASE.seasonal.dbEur) +
    cents(SHOWCASE.seasonal.tuiEur) +
    cents(SHOWCASE.seasonal.holidayFuelEur) +
    cents(SHOWCASE.seasonal.autobahnEur) +
    cents(SHOWCASE.seasonal.christmasEur) +
    cents(SHOWCASE.seasonal.decemberGroceriesExtraEur);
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
    push({
      accountKey: "giroJan",
      // The 1st, before the household transfer and the mortgage, so the Giro stays >= 0.
      date: dateOn(month, 1),
      payee: "Gehalt Brückner Technik GmbH",
      cents: cents(SHOWCASE.janNetEur),
      flow: "income",
      category: salaryFullTime,
      contractKey: null,
      transferPairId: null,
    });
    push({
      accountKey: "giroLena",
      date: dateOn(month, 27),
      payee: "Klinikum Fürth gGmbH",
      cents: cents(SHOWCASE.lenaNetEur),
      flow: "income",
      category: salaryPartTime,
      contractKey: null,
      transferPairId: null,
    });
    push({
      accountKey: "joint",
      date: dateOn(month, 10),
      payee: "Familienkasse",
      cents: 2 * cents(SHOWCASE.kindergeldPerChildEur),
      flow: "income",
      category: "Government Benefits",
      contractKey: null,
      transferPairId: null,
    });
    if (month.key === "2025-11") {
      push({
        accountKey: "giroJan",
        date: dateOn(month, 1),
        payee: "Gehalt Brückner Technik GmbH",
        cents: cents(SHOWCASE.janNetEur * SHOWCASE.weihnachtsgeldFactor),
        flow: "income",
        category: salaryFullTime,
        contractKey: null,
        transferPairId: null,
      });
    }
    if (month.key === "2026-03") {
      push({
        accountKey: "giroJan",
        date: dateOn(month, 12),
        payee: "Finanzamt",
        cents: cents(SHOWCASE.taxRefundEur),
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
      dateOn(month, 1),
      "Gemeinschaftskonto",
    );
    pair(
      "giroJan",
      "bauspar",
      cents(SHOWCASE.bausparMonthlyEur),
      dateOn(month, 2),
      "Schwäbisch Hall",
    );
    pair(
      "giroJan",
      "miaGiro",
      month.month % 2 === 0
        ? cents(SHOWCASE.taschengeld.highEur)
        : cents(SHOWCASE.taschengeld.lowEur),
      dateOn(month, 3),
      "Taschengeld Mia",
    );
    pair("joint", "paulSpar", cents(40), dateOn(month, 4), "Sparbuch Paul");
    push({
      accountKey: "giroJan",
      date: dateOn(month, 6),
      payee: "Sparkasse",
      cents: cents(SHOWCASE.accountFeeEur),
      flow: "expense",
      category: "Fees",
      contractKey: null,
      transferPairId: null,
    });
    for (const contract of contracts) {
      if (!contractDue(contract, month)) continue;
      push({
        accountKey: contract.accountKey,
        date: dateOn(month, 6),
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
        holding.accountKey === "depotJoint" ||
        holding.owner === "mia" ||
        holding.owner === "paul"
          ? "joint"
          : holding.owner === "lena"
            ? "giroLena"
            : "giroJan";
      push({
        accountKey: payer,
        date: dateOn(month, seed.sparplanDay),
        payee: seed.sparplanEur >= 100 ? holding.name : holding.name,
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
  bookExchangeAndXbt(holdings, push, logbook);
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
    if (!Object.hasOwn(SHOWCASE.openingCents, row.key)) {
      throw new Error(`Showcase opening missing for ${row.key}`);
    }
    const opening =
      SHOWCASE.openingCents[row.key as keyof typeof SHOWCASE.openingCents];
    const net = signedOf(bookings, row.key);
    if (
      row.key === "giroJan" ||
      row.key === "giroLena" ||
      row.key === "joint" ||
      row.key === "notgroschen"
    ) {
      row.endingCents = opening + net;
    }
    if (opening + net !== row.endingCents) {
      throw new Error(
        `Showcase ${row.key} opening ${opening} plus bookings ${net} is not ${row.endingCents}`,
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
    if ((row.openingCents ?? 0) < 0) {
      throw new Error(`Showcase opening for ${row.key} is ${row.openingCents}`);
    }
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
    users: 4,
    households: 1,
    accounts: accounts.length,
    watchlist: watchlist.length,
    alerts: alerts.length,
    holdings: holdings.length,
    ...showcaseSectionCounts(accounts, holdings),
    transactions: logbook.length,
    budget_entries: entries.length,
    budget_transactions: bookings.length,
    budget_rules: rules.length,
    contracts: contracts.length,
    cash_wallet_links: cashLinks.length,
    statements: statements.length,
    aum_snapshots: snapshots.length,
    goals: goals.length,
    import_jobs: activity.importJobs.length,
    ai_conversations: activity.aiConversations.length,
  };

  return {
    salaryFullTime,
    salaryPartTime,
    xbtFootnoteKey: XBT_MANUAL_FOOTNOTE_KEY,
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
    watchlist,
    alerts,
    importJobs: activity.importJobs,
    aiConversations: activity.aiConversations,
    aiCredits: activity.aiCredits,
    priceMarkedAt: activity.priceMarkedAt,
    memberViews,
    counts,
  };

  function account(
    key: string,
    owner: ShowcasePersonKey,
    name: string,
    accountType: string,
    attribution: ShowcaseAccount["attribution"],
    ownerLabel: string,
    institutionName: string | null,
    network: string | null,
    ibanRow: { last4: string; full: string } | null,
    savingsAccount: boolean,
    isPortemonnaie: boolean,
    endingCents: number | null,
    sortOrder: number,
  ): ShowcaseAccount {
    return {
      key,
      id: sid(`account:${key}`),
      owner,
      name,
      slug: key,
      accountType,
      attribution,
      ownerLabel,
      institutionName,
      network,
      ibanLast4: ibanRow?.last4 ?? null,
      ibanFull: ibanRow?.full ?? null,
      savingsAccount,
      isPortemonnaie,
      includeInTotal: false,
      yourValueCents: null,
      remainingPrincipalCents: null,
      linkedLoanKey: null,
      illiquidMeta: null,
      endingCents,
      openingCents: null,
      sortOrder,
    };
  }
}

export function showcaseCounts(plan: ShowcasePlan): Record<string, number> {
  return plan.counts;
}
