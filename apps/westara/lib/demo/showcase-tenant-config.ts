/**
 * One config for the Familie Sommer showcase tenant (v2 — full-year 2026).
 * Calibrated to Scio's German middle-class family benchmarks (v2, 22 Dec 2026)
 * and the Showcase Seed Coverage Matrix (23 Dec 2026):
 * parents in late 30s, 1 child, 95 m² apartment (385k € / 272k € mortgage),
 * Car 1 (16.5k €, included), Car 2 (9.5k €, opt-in excluded), heirloom watch (2.8k €, opt-in excluded),
 * ~26.5k € Giro/Tagesgeld/Festgeld/Bauspar/Travel Cash, ~30k € stock/ETF depot + watch-only BTC/XBT sleeve,
 * 206,000 € net worth at clock.
 * Approved DE/EU bank and merchant names as plain labels only (no real logos, no "partner"/"official" wording).
 * Every euro figure, BLZ, ISIN, and weight lives here.
 */

import { BUDGET_INCOME_CATEGORY_OPTIONS } from "@/lib/captain/budget/budget-categories-shared";

export const SHOWCASE_CLOCK = "2026-12-31";
export const SHOWCASE_BOOK_START = "2026-01-01";
export const SHOWCASE_OPENING_DATE = "2025-12-31";

/** Exact login and profile emails. The guard accepts this set (plus legacy viewer on replace). */
export const SHOWCASE_EMAILS = {
  jan: "showcase@westara.io",
  lena: "lena.sommer@westara.io",
  mia: "mia.sommer@westara.io",
} as const;

/** Retired viewer profile from earlier 2-child showcase seeds, accepted on purge/replace. */
export const SHOWCASE_LEGACY_EMAILS = ["paul.sommer@westara.io"] as const;

export type ShowcasePersonKey = keyof typeof SHOWCASE_EMAILS;

/** Jan and Lena sign in. Mia is a viewer profile with no password. */
export const SHOWCASE_PEOPLE = {
  jan: { name: "Jan Sommer", role: "owner", login: true },
  lena: { name: "Lena Sommer", role: "member", login: true },
  mia: { name: "Mia Sommer", role: "viewer", login: false },
} as const;

export const SHOWCASE = {
  clock: SHOWCASE_CLOCK,
  householdName: "Familie Sommer",
  persona: "typical German middle-class homeowning family",
  showcaseLabel: "Westara Showcase",
  /** Family seats: two logins plus one child viewer profile need Family. */
  planId: "saas_family",
  compedUntil: "2027-12-31T00:00:00.000Z",
  locale: "de",
  /** 385k home + 16.5k Car 1 - 272k mortgage = 129.5k included Sachwerte + 26.5k cash + 50k depot/BTC = 206,000 €. */
  netWorthEur: 206_000,
  mortgageRemainingEur: 272_000,
  holdingsTargetEur: 50_000,
  /** Economic (income − consumption) / income. Savings and account transfers are not consumption. */
  savingsRateTarget: 0.16,
  /** 2026 statutory Kindergeld for 1 child (Scio v2). */
  kindergeldPerChildEur: 259,
  janNetEur: 3_650,
  lenaNetEur: 2_100,
  weihnachtsgeldEur: 1_750,
  urlaubsgeldEur: 850,
  taxRefundEur: 1_280,
  jointTransferEur: 2_150,
  mortgagePaymentEur: 1_180,
  hausgeldEur: 390,
  /** BDEW Oct 2026 anchor (~108 €/mo, Scio v2 E1). */
  electricityEur: 108,
  internetEur: 44.99,
  mobileEur: 19.99,
  rundfunkQuarterEur: 55.08,
  streamingVideoEur: 13.99,
  streamingMusicEur: 17.99,
  streamingFamilyEur: 9.99,
  ticketEur: 63,
  /** Classic January bill wall (Scio v2 E1): Allianz Kfz 890 + Kfz-Steuer 164 + HUK Hausrat 148 = 1,202 €. */
  kfzYearEur: 890,
  kfzTaxYearEur: 164,
  hausratYearEur: 148,
  buEur: 74,
  riesterEur: 120,
  kitaEur: 185,
  sportEur: 64,
  sportChannelEur: 20,
  accountFeeEur: 5.9,
  sparplan: {
    eunlEur: 175,
    vwceEur: 125,
    miaEur: 50,
  },
  bausparMonthlyEur: 50,
  taschengeld: { lowEur: 20, highEur: 25 },
  sapSaleProceedsEur: 480,
  clothingRefundEur: 45.9,
  dividends: { allianzEur: 64, sapEur: 32, siemensEur: 48 },
  /** Private car sale (+9,500 €) and replacement used family car (-11,200 €) settled same day in Sep 2026 (net -1,700 €). */
  carTrade: {
    saleProceedsEur: 9_500,
    replacementCostEur: 11_200,
  },
  seasonal: {
    /** Jan: annual heating / Nebenkosten true-up = 380 €. */
    heatingTrueUpEur: 740,
    /** Feb: house maintenance (plumber / heating service) = 420 €. */
    houseMaintenanceEur: 780,
    /** Apr: Easter family trip (5 days) = 680 €. */
    springHolidayEur: 490,
    springTrainEur: 190,
    /** May: modest renovation + IKEA furniture refresh = 1,270 €. */
    renovationIkeaEur: 880,
    renovationHardwareEur: 590,
    /** Jun: summer holiday booking deposit = 1,050 € (partially offset by +850 € Urlaubsgeld). */
    summerBookingEur: 950,
    /** Jul/Aug: main summer family holiday = 2,450 € spread across Jul & Aug. */
    summerHolidayJulEur: 2_350,
    summerHolidayAugEur: 380,
    holidayFuelEur: 112,
    autobahnEur: 38,
    /** Oct: unscheduled car repair + TÜV + winter tires = 780 €, larger purchase (MediaMarkt) = 840 €, autumn trip = 460 €. */
    carRepairEur: 780,
    largerPurchaseEur: 840,
    autumnTripEur: 460,
    /** Dec: Christmas gifts & festive food & winter trip = 1,380 € total. */
    christmasEur: 1_680,
    decemberGroceriesExtraEur: 380,
    winterTripEur: 520,
  },
  variableMonthlyEur: {
    Groceries: 690,
    Restaurants: 205,
    Transport: 345,
    Clothing: 140,
    "Home & Repairs": 105,
    "Health & Medical": 40,
    "Entertainment & Sport": 155,
    "Childcare & School": 110,
    "Gifts & Events": 70,
    Donations: 25,
    Miscellaneous: 50,
    "Personal Care": 50,
  },
  /** Planned = average × this, except the two categories left slightly over. */
  planUplift: 1.05,
  overPlanFactor: 0.92,
  overPlanCategories: ["Restaurants", "Clothing"] as const,
  homeEur: 385_000,
  homeM2: 95,
  /** Car 1 included in net worth (16,500 €); Car 2 (9,500 €) and heirloom watch (2,800 €) opt-in excluded (includeInTotal = false, M-40). */
  carMainEur: 16_500,
  carSecondEur: 9_500,
  valuableWatchEur: 2_800,
  carAnnualDepreciationEur: 3_600,
  /** Operating balances totaling 8,000 €; savings accounts carry the remaining 18,500 € = 26,500 € total cash. */
  operatingEur: {
    giroJan: 2_850,
    giroLena: 1_450,
    joint: 3_200,
    card: -480,
    /** Portemonnaie Jan + Portemonnaie Lena. Sum stays 85. */
    wallet: 50,
    walletLena: 35,
    mia: 295,
    travelCash: 600,
  },
  /** Urlaub (Santander Tagesgeld) is a real account carved out of the savings pile; the other slices stay inside Notgroschen. */
  urlaubSavingsEur: 2_700,
  /** Savings pile split (18,500 € total): Notgroschen (ING), Festgeld 12M (Commerzbank), Urlaub (Santander), Bauspar (Postbank). */
  savingsWeights: {
    notgroschen: 9_800,
    festgeld: 4_000,
    urlaub: 2_700,
    bauspar: 2_000,
  },
  /**
   * One unallocated test BLZ. Bundesbank clearing codes start at 10000000.
   * Check digits are still generated, so the app IBAN check passes.
   */
  blz: {
    sparkasse: "00000000",
    dkb: "00000000",
    ing: "00000000",
    santander: "00000000",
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
    { symbol: "VWCE.DE", alertType: "price_above", threshold: "145" },
  ],
  /** 10-digit fictional account numbers. Distinct. Check digits are generated. */
  accountNumbers: {
    giroJan: "1002041801",
    giroLena: "1002041802",
    joint: "1002041803",
    notgroschen: "1002041804",
    mia: "1002041805",
    festgeld: "1002041806",
    urlaub: "1002041807",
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
  specValueEur: number;
  specQty: number;
  /** True when the row keeps its exact spec euro value instead of scaling. */
  extra: boolean;
  sparplanEur: number;
  sparplanDay: number;
};

/**
 * 30,000 € portfolio (28,500 € stock/ETF/statement depot + 1,500 € watch-only BTC/XBT sleeve, no trading):
 * - Global MSCI/FTSE ETFs (21,000 €) with 350 €/mo Sparplan
 * - 3 German blue-chip stocks (5,500 €)
 * - 2 report-priced statement Fonds (2,000 €, quoteMode statement)
 * - Small watch-only Bitcoin BTC (SHA-256, 1,100 €) and Bitcoin XBT (BLAKE2b chain, 400 €) sleeves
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
    specValueEur: 13_500,
    specQty: 128,
    extra: false,
    sparplanEur: SHOWCASE.sparplan.eunlEur,
    sparplanDay: 2,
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
    specValueEur: 6_200,
    specQty: 47,
    extra: false,
    sparplanEur: SHOWCASE.sparplan.vwceEur,
    sparplanDay: 15,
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
    specValueEur: 1_300,
    specQty: 12,
    extra: false,
    sparplanEur: SHOWCASE.sparplan.miaEur,
    sparplanDay: 2,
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
    specValueEur: 2_200,
    specQty: 7,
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
    specValueEur: 1_900,
    specQty: 8,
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
    specValueEur: 1_400,
    specQty: 6.5,
    extra: false,
    sparplanEur: 0,
    sparplanDay: 1,
  },
  {
    key: "nordsternFonds",
    name: "Nordstern Weltfonds",
    isin: null,
    symbol: "NWF01",
    pricingTicker: null,
    coingeckoId: null,
    assetClass: "other",
    quoteMode: "statement",
    accountKey: "depotJan",
    specValueEur: 1_200,
    specQty: 10,
    extra: true,
    sparplanEur: 0,
    sparplanDay: 1,
  },
  {
    key: "rheinlandFonds",
    name: "Rheinland Balance Fonds",
    isin: null,
    symbol: "RBF02",
    pricingTicker: null,
    coingeckoId: null,
    assetClass: "other",
    quoteMode: "statement",
    accountKey: "depotJoint",
    specValueEur: 800,
    specQty: 8,
    extra: true,
    sparplanEur: 0,
    sparplanDay: 1,
  },
  {
    key: "btcWatch",
    name: "Bitcoin BTC",
    isin: null,
    symbol: "BTC",
    pricingTicker: "BTC-EUR",
    coingeckoId: "bitcoin",
    assetClass: "bitcoin",
    quoteMode: "market",
    accountKey: "btcWatch",
    specValueEur: 1_100,
    specQty: 0.0135,
    extra: true,
    sparplanEur: 0,
    sparplanDay: 1,
  },
  {
    key: "xbtWatch",
    name: "Bitcoin XBT",
    isin: null,
    symbol: "BTCB2",
    pricingTicker: "BTCB2",
    coingeckoId: null,
    assetClass: "bitcoin",
    quoteMode: "statement",
    accountKey: "xbtWatch",
    specValueEur: 400,
    specQty: 5.5,
    extra: true,
    sparplanEur: 0,
    sparplanDay: 1,
  },
];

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
