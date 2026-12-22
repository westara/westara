/**
 * One config for the Familie Sommer showcase tenant.
 * Every euro figure, BLZ, ISIN, and weight lives here.
 * Derived totals (holding sizes, cash plug, variable scale) are computed
 * from these inputs so the net-worth identity stays exact.
 */

import { BUDGET_INCOME_CATEGORY_OPTIONS } from "@/lib/captain/budget/budget-categories-shared";

export const SHOWCASE_CLOCK = "2026-10-31";
export const SHOWCASE_BOOK_START = "2025-11-01";
export const SHOWCASE_OPENING_DATE = "2025-10-31";

/** Exact login and profile emails. The guard accepts this set and no other. */
export const SHOWCASE_EMAILS = {
  jan: "showcase@westara.io",
  lena: "lena.sommer@westara.io",
  mia: "mia.sommer@westara.io",
  paul: "paul.sommer@westara.io",
} as const;

export type ShowcasePersonKey = keyof typeof SHOWCASE_EMAILS;

/** Jan and Lena sign in. Mia and Paul are viewer profiles with no password. */
export const SHOWCASE_PEOPLE = {
  jan: { name: "Jan Sommer", role: "owner", login: true },
  lena: { name: "Lena Sommer", role: "member", login: true },
  mia: { name: "Mia Sommer", role: "viewer", login: false },
  paul: { name: "Paul Sommer", role: "viewer", login: false },
} as const;

export const SHOWCASE = {
  clock: SHOWCASE_CLOCK,
  householdName: "Familie Sommer",
  persona: "typical homeowning family",
  showcaseLabel: "Westara Showcase",
  /** Family seats: Solo allows one member. Two logins plus two child profiles need Family. */
  planId: "saas_family",
  compedUntil: "2027-10-31T00:00:00.000Z",
  locale: "de",
  netWorthEur: 325_000,
  mortgageRemainingEur: 200_000,
  holdingsTargetEur: 55_000,
  /** Economic (income − consumption) / income. Savings and account transfers are not consumption. */
  savingsRateTarget: 0.16,
  kindergeldPerChildEur: 259,
  janNetEur: 3_950,
  lenaNetEur: 1_780,
  weihnachtsgeldFactor: 0.6,
  taxRefundEur: 1_180,
  jointTransferEur: 2_200,
  mortgagePaymentEur: 1_290,
  hausgeldEur: 310,
  electricityEur: 118,
  internetEur: 44.95,
  mobileEur: 19.99,
  rundfunkQuarterEur: 55.08,
  netflixEur: 13.99,
  spotifyEur: 17.99,
  disneyEur: 9.99,
  primeYearEur: 89.9,
  ticketEur: 63,
  kfzYearEur: 486,
  hausratYearEur: 214,
  buEur: 78,
  riesterEur: 162,
  kitaEur: 102,
  sportEur: 39,
  skyEur: 20,
  accountFeeEur: 6.9,
  sparplan: {
    eunlEur: 250,
    vwceEur: 150,
    miaEur: 50,
    paulEur: 50,
    daxEur: 40,
    unirakEur: 40,
  },
  bausparMonthlyEur: 50,
  taschengeld: { lowEur: 20, highEur: 25 },
  ethSaleProceedsEur: 640,
  zalandoRefundEur: 45.9,
  dividends: { allianzEur: 86.4, sapEur: 42, dwsEur: 64 },
  seasonal: {
    bookingEur: 1_450,
    dbEur: 290,
    tuiEur: 3_100,
    holidayFuelEur: 86,
    autobahnEur: 18.5,
    christmasEur: 650,
    decemberGroceriesExtraEur: 180,
  },
  variableMonthlyEur: {
    Groceries: 820,
    Restaurants: 180,
    Transport: 230,
    Clothing: 140,
    "Home & Repairs": 120,
    "Health & Medical": 45,
    "Entertainment & Sport": 90,
    "Childcare & School": 60,
    "Gifts & Events": 70,
    Donations: 20,
    Miscellaneous: 60,
  },
  /** Planned = average × this, except the two categories left slightly over. */
  planUplift: 1.05,
  overPlanFactor: 0.92,
  overPlanCategories: ["Restaurants", "Clothing"] as const,
  homeEur: 420_000,
  homeM2: 105,
  touranEur: 21_500,
  ebikeEur: 2_400,
  goldEur: 4_900,
  /** Operating balances kept from the spec. Kids' cash is part of the cash plug. */
  operatingEur: {
    giroJan: 2_840,
    giroLena: 1_120,
    joint: 3_460,
    card: -612,
    /** Portemonnaie Jan. Portemonnaie Lena has a second cash wallet (walletLena). Sum stays 85. */
    wallet: 50,
    walletLena: 35,
    mia: 240,
    paul: 780,
  },
  /** Savings pile split in the spec Notgroschen : Urlaub : Bauspar ratio. Bauspar is the cent plug. */
  savingsWeights: { notgroschen: 14_500, urlaub: 4_200, bauspar: 9_350 },
  /**
   * Ledger openings on 2025-10-31, in cents. The book has to reach the
   * endings from these figures. It does not back-solve an opening.
   * Giro openings sit below the post-drift endings (Jan 2,858.40 €,
   * Lena 1,112.70 €) so the year nets +1,240 € and +380 €. Notgroschen
   * opens 1,608.90 € higher. The October drift moves that surplus onto
   * the Giros, the endings stay put, and the 325k identity stays exact.
   */
  openingCents: {
    giroJan: 161_840,
    giroLena: 73_270,
    joint: 346_000,
    notgroschen: 590_366,
    urlaub: 198_950,
    wallet: 5_000,
    walletLena: 3_500,
    bauspar: 382_900,
    miaGiro: 24_000,
    paulSpar: 78_000,
  },
  /**
   * One unallocated test BLZ. Bundesbank clearing codes start at 10000000.
   * Check digits are still generated, so the app IBAN check passes.
   */
  blz: {
    sparkasseNuernberg: "00000000",
    ing: "00000000",
    dkb: "00000000",
  },
  /** Symbols Jan watches. No invented prices. */
  radarWatch: [
    { symbol: "BMW.DE", assetClass: "eu_equity", notes: "BMW" },
    { symbol: "ADS.DE", assetClass: "eu_equity", notes: "Adidas" },
    { symbol: "RHM.DE", assetClass: "eu_equity", notes: "Rheinmetall" },
    { symbol: "IFX.DE", assetClass: "eu_equity", notes: "Infineon" },
  ],
  /** Two price alerts on symbols the book already prices. */
  radarAlerts: [
    { symbol: "EUNL.DE", alertType: "price_below", threshold: "90" },
    { symbol: "BTC", alertType: "price_above", threshold: "100000" },
  ],
  /** 10-digit fictional account numbers. Distinct. Check digits are generated. */
  accountNumbers: {
    giroJan: "1002041801",
    giroLena: "1002041802",
    joint: "1002041803",
    notgroschen: "1002041804",
    mia: "1002041805",
    paul: "1002041806",
  },
} as const;

export type HoldingSeed = {
  key: string;
  name: string;
  isin: string | null;
  symbol: string;
  pricingTicker: string | null;
  coingeckoId: string | null;
  assetClass: "etf" | "eu_equity" | "bitcoin" | "other";
  quoteMode: "market" | "statement";
  accountKey: string;
  /** Spec euro weight before the 55k scale. Extras are already at their showcase size. */
  specValueEur: number;
  specQty: number;
  extra: boolean;
  sparplanEur: number;
  sparplanDay: number;
};

/**
 * Original 12 plus DAX sparplan, UniRak, a BTC exchange book, and a small Bitcoin XBT (BLAKE2b) wallet.
 * DWS Top Dividende LD, UniGlobal, and UniRak use their Yahoo Frankfurt NAV tickers.
 * Deka-Fonds, Fondak, and DWS Vermögensbildungsfonds I are report-priced Fonds:
 * asset class other and quoteMode statement, the same pair the fund sheet writes.
 */
export const SHOWCASE_HOLDING_SEEDS: readonly HoldingSeed[] = [
  {
    key: "eunl",
    name: "iShares Core MSCI World",
    isin: "IE00B4L5Y983",
    symbol: "EUNL",
    pricingTicker: "EUNL.DE",
    coingeckoId: null,
    assetClass: "etf",
    quoteMode: "market",
    accountKey: "depotJan",
    specValueEur: 32_500,
    specQty: 310,
    extra: false,
    sparplanEur: SHOWCASE.sparplan.eunlEur,
    sparplanDay: 1,
  },
  {
    key: "vwce",
    name: "Vanguard FTSE All-World",
    isin: "IE00BK5BQT80",
    symbol: "VWCE",
    pricingTicker: "VWCE.DE",
    coingeckoId: null,
    assetClass: "etf",
    quoteMode: "market",
    accountKey: "depotLena",
    specValueEur: 16_000,
    specQty: 120,
    extra: false,
    sparplanEur: SHOWCASE.sparplan.vwceEur,
    sparplanDay: 15,
  },
  {
    key: "em",
    name: "Xtrackers MSCI Emerging Markets",
    isin: "IE00BTJRMP35",
    symbol: "XMME",
    pricingTicker: "XMME.DE",
    coingeckoId: null,
    assetClass: "etf",
    quoteMode: "market",
    accountKey: "depotJan",
    specValueEur: 8_700,
    specQty: 150,
    extra: false,
    sparplanEur: 0,
    sparplanDay: 1,
  },
  {
    key: "dws",
    name: "DWS Top Dividende",
    isin: "DE0009848119",
    symbol: "DWS-TD",
    pricingTicker: "0P00000G7B.F",
    coingeckoId: null,
    assetClass: "etf",
    quoteMode: "market",
    accountKey: "depotJan",
    specValueEur: 5_600,
    specQty: 40,
    extra: false,
    sparplanEur: 0,
    sparplanDay: 1,
  },
  {
    key: "uniglobal",
    name: "UniGlobal",
    isin: "DE0008491051",
    symbol: "UNIGLB",
    pricingTicker: "0P00000P01.F",
    coingeckoId: null,
    assetClass: "etf",
    quoteMode: "market",
    accountKey: "depotJan",
    specValueEur: 5_400,
    specQty: 15,
    extra: false,
    sparplanEur: 0,
    sparplanDay: 1,
  },
  {
    key: "alv",
    name: "Allianz SE",
    isin: "DE0008404005",
    symbol: "ALV",
    pricingTicker: "ALV.DE",
    coingeckoId: null,
    assetClass: "eu_equity",
    quoteMode: "market",
    accountKey: "depotJan",
    specValueEur: 3_500,
    specQty: 10,
    extra: false,
    sparplanEur: 0,
    sparplanDay: 1,
  },
  {
    key: "sap",
    name: "SAP SE",
    isin: "DE0007164600",
    symbol: "SAP",
    pricingTicker: "SAP.DE",
    coingeckoId: null,
    assetClass: "eu_equity",
    quoteMode: "market",
    accountKey: "depotLena",
    specValueEur: 2_900,
    specQty: 12,
    extra: false,
    sparplanEur: 0,
    sparplanDay: 1,
  },
  {
    key: "sie",
    name: "Siemens AG",
    isin: "DE0007236101",
    symbol: "SIE",
    pricingTicker: "SIE.DE",
    coingeckoId: null,
    assetClass: "eu_equity",
    quoteMode: "market",
    accountKey: "depotLena",
    specValueEur: 2_300,
    specQty: 10,
    extra: false,
    sparplanEur: 0,
    sparplanDay: 1,
  },
  {
    key: "mbg",
    name: "Mercedes-Benz Group",
    isin: "DE0007100000",
    symbol: "MBG",
    pricingTicker: "MBG.DE",
    coingeckoId: null,
    assetClass: "eu_equity",
    quoteMode: "market",
    accountKey: "depotLena",
    specValueEur: 1_500,
    specQty: 25,
    extra: false,
    sparplanEur: 0,
    sparplanDay: 1,
  },
  {
    key: "kinderMia",
    name: "iShares Core MSCI World",
    isin: "IE00B4L5Y983",
    symbol: "EUNL",
    pricingTicker: "EUNL.DE",
    coingeckoId: null,
    assetClass: "etf",
    quoteMode: "market",
    accountKey: "depotMia",
    specValueEur: 2_350,
    specQty: 22,
    extra: false,
    sparplanEur: SHOWCASE.sparplan.miaEur,
    sparplanDay: 1,
  },
  {
    key: "kinderPaul",
    name: "iShares Core MSCI World",
    isin: "IE00B4L5Y983",
    symbol: "EUNL",
    pricingTicker: "EUNL.DE",
    coingeckoId: null,
    assetClass: "etf",
    quoteMode: "market",
    accountKey: "depotPaul",
    specValueEur: 2_350,
    specQty: 23,
    extra: false,
    sparplanEur: SHOWCASE.sparplan.paulEur,
    sparplanDay: 15,
  },
  {
    key: "btc",
    name: "Bitcoin",
    isin: null,
    symbol: "BTC",
    pricingTicker: null,
    coingeckoId: "bitcoin",
    assetClass: "bitcoin",
    quoteMode: "market",
    accountKey: "btcWallet",
    specValueEur: 4_200,
    specQty: 0.05,
    extra: false,
    sparplanEur: 0,
    sparplanDay: 1,
  },
  {
    key: "eth",
    name: "Ethereum",
    isin: null,
    symbol: "ETH",
    pricingTicker: null,
    coingeckoId: "ethereum",
    assetClass: "bitcoin",
    quoteMode: "market",
    accountKey: "depotLena",
    specValueEur: 1_700,
    specQty: 0.6,
    extra: false,
    sparplanEur: 0,
    sparplanDay: 1,
  },
  {
    key: "dax",
    name: "iShares Core DAX",
    isin: "DE0005933931",
    symbol: "EXS1",
    pricingTicker: "EXS1.DE",
    coingeckoId: null,
    assetClass: "etf",
    quoteMode: "market",
    accountKey: "depotJoint",
    specValueEur: 1_800,
    specQty: 10,
    extra: true,
    sparplanEur: SHOWCASE.sparplan.daxEur,
    sparplanDay: 1,
  },
  {
    key: "unirak",
    name: "UniRak",
    isin: "DE0008491044",
    symbol: "UNIRAK",
    pricingTicker: "0P00000OXJ.F",
    coingeckoId: null,
    assetClass: "etf",
    quoteMode: "market",
    accountKey: "depotJoint",
    specValueEur: 1_600,
    specQty: 12,
    extra: true,
    sparplanEur: SHOWCASE.sparplan.unirakEur,
    sparplanDay: 15,
  },
  {
    key: "btcExchange",
    name: "Bitcoin",
    isin: null,
    symbol: "BTC",
    pricingTicker: null,
    coingeckoId: "bitcoin",
    assetClass: "bitcoin",
    quoteMode: "market",
    accountKey: "btcExchange",
    specValueEur: 980,
    specQty: 0.012,
    extra: true,
    sparplanEur: 0,
    sparplanDay: 8,
  },
  {
    key: "xbt",
    name: "Bitcoin XBT",
    isin: null,
    symbol: "BTCB2",
    pricingTicker: null,
    coingeckoId: null,
    assetClass: "bitcoin",
    quoteMode: "market",
    accountKey: "xbtWallet",
    specValueEur: 420,
    /** ~270 € per unit, near the xbt.live reference the seed marks to. */
    specQty: 1.55,
    extra: true,
    sparplanEur: 0,
    sparplanDay: 1,
  },
  {
    key: "deka",
    name: "Deka-Fonds",
    isin: "DE0008474503",
    symbol: "847450",
    pricingTicker: null,
    coingeckoId: null,
    assetClass: "other",
    quoteMode: "statement",
    accountKey: "depotJan",
    specValueEur: 3_200,
    specQty: 22,
    extra: true,
    sparplanEur: 0,
    sparplanDay: 1,
  },
  {
    key: "fondak",
    name: "Fondak",
    isin: "DE0008471012",
    symbol: "847101",
    pricingTicker: null,
    coingeckoId: null,
    assetClass: "other",
    quoteMode: "statement",
    accountKey: "depotLena",
    specValueEur: 2_400,
    specQty: 14,
    extra: true,
    sparplanEur: 0,
    sparplanDay: 1,
  },
  {
    key: "dwsWealth",
    name: "DWS Vermögensbildungsfonds I",
    isin: "DE0008476524",
    symbol: "847652",
    pricingTicker: null,
    coingeckoId: null,
    assetClass: "other",
    quoteMode: "statement",
    accountKey: "depotJoint",
    specValueEur: 1_800,
    specQty: 8,
    extra: true,
    sparplanEur: 0,
    sparplanDay: 1,
  },
];

/**
 * Logbook buy dates and quantity weights for the four crypto rows.
 * Each date is on or after a stored close. ETH's buy stays before the
 * 2026-04-16 sale. Cash transfers keep their own dates and amounts.
 *
 * Dates are public daily closes versus 2026-10-31, so unrealized gains
 * sit in a mild mix (ETH slightly down, the Bitcoin rows slightly up).
 * BTC and ETH use CoinGecko EUR (Berlin day). BTCB2 uses the xbt.live
 * reference from 2026-09-01; those days are also mild on the BTC chart.
 */
export const SHOWCASE_CRYPTO_BUYS = {
  btc: [{ date: "2026-04-18", weight: 1 }],
  eth: [{ date: "2026-03-17", weight: 1 }],
  btcExchange: [
    { date: "2026-04-18", weight: 1 },
    { date: "2026-04-26", weight: 1 },
    { date: "2026-05-03", weight: 1 },
    { date: "2026-05-09", weight: 1 },
    { date: "2026-05-18", weight: 1 },
    { date: "2026-05-22", weight: 1 },
    { date: "2026-08-22", weight: 1 },
    { date: "2026-08-26", weight: 1 },
    { date: "2026-08-31", weight: 1 },
    { date: "2026-09-08", weight: 1 },
    { date: "2026-09-12", weight: 1 },
    { date: "2026-09-16", weight: 1 },
  ],
  xbt: [
    { date: "2026-09-03", weight: 3 },
    { date: "2026-09-08", weight: 3 },
    { date: "2026-09-20", weight: 3 },
    { date: "2026-10-28", weight: 1 },
  ],
} as const;

export function showcaseSalaryCategory(kind: "full" | "part"): string {
  const values = BUDGET_INCOME_CATEGORY_OPTIONS.map((row) => row.value);
  if (values.includes("Salary")) return "Salary";
  if (kind === "full" && values.includes("Salary — Full-time")) {
    return "Salary — Full-time";
  }
  if (kind === "part" && values.includes("Salary — Part-time")) {
    return "Salary — Part-time";
  }
  return "Other Income";
}

export function eurToCents(value: number): number {
  return Math.round(value * 100);
}
