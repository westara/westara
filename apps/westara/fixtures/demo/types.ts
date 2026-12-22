import type { CaptainLocale } from "@/lib/i18n/config";

export const DEMO_HOUSEHOLD_IDS = [
  "empty-free",
  "solo-trial",
  "solo-paid",
  "solo-canceled",
  "family",
  "edge-ai-off",
] as const;

export type DemoHouseholdId = (typeof DEMO_HOUSEHOLD_IDS)[number];

export const DEMO_SCENARIO_IDS = [
  "accounts",
  "illiquid",
  "fleet",
  "quotes",
  "logbook",
  "import-workbook",
  "budget-plan",
  "actuals",
  "rules",
  "contracts",
  "statements-receipts",
  "ais",
  "brokers-btc",
  "ai-credits",
  "two-factor",
  "locales",
  "morning",
  "gates",
] as const;

export type DemoScenarioId = (typeof DEMO_SCENARIO_IDS)[number];

export type DemoRole = "owner" | "member" | "viewer";
export type DemoTotpState = "off" | "pending" | "on";
export type DemoQuoteState = "fresh" | "stale" | "missing" | "delisted";

export type DemoAccountType =
  | "bank_cash"
  | "bank_portfolio"
  | "btc_wallet"
  | "btc_exchange"
  | "loan"
  | "membership"
  | "other"
  | "home"
  | "property"
  | "vehicle"
  | "valuable"
  | "receivable"
  | "credit_card";

export type DemoTransactionType =
  | "buy"
  | "sell"
  | "dividend"
  | "transfer_in"
  | "transfer_out"
  | "stock_split"
  | "fee"
  | "opening_balance";

export type DemoAssetClass =
  | "bitcoin"
  | "us_equity"
  | "eu_equity"
  | "etf"
  | "cash"
  | "other";

export type DemoUser = {
  id: string;
  email: string;
  name: string;
  locale: CaptainLocale;
  householdId: DemoHouseholdId;
  role: DemoRole;
  totp: DemoTotpState;
};

export type DemoHousehold = {
  id: DemoHouseholdId;
  householdUuid: string;
  name: string;
  ownerEmail: string;
  planId: "saas_free" | "saas_pro" | "saas_family";
  billingMode: "subscription" | "trial" | "comped" | "none";
  subscriptionStatus: string | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  signupTrialUsedAt: string | null;
  currentPeriodEnd: string | null;
  compedUntil: string | null;
  compedNote: string | null;
  aiAutoDisabled: boolean;
  illiquidEnabled: boolean;
  contractsEnabled: boolean;
};

export type DemoInvite = {
  id: string;
  householdId: DemoHouseholdId;
  email: string;
  role: "member" | "viewer";
  /** Deterministic hash. Not a live invite token. */
  tokenHash: string;
  expiresAt: string;
};

export type DemoAccount = {
  id: string;
  householdId: DemoHouseholdId;
  slug: string;
  name: string;
  accountType: DemoAccountType;
  currency: string;
  attribution: "unassigned" | "mine" | "joint" | "partner";
  network: string | null;
  ibanLast4: string | null;
  yourValue: string | null;
  includeInTotal: boolean;
  /** False keeps a loan out of net worth and the Konten ring. */
  isActive: boolean;
  remainingPrincipal: string | null;
  linkedLoanSlug: string | null;
  sortOrder: number;
};

/**
 * Family Übersicht / Konten ring after the linked-home rows.
 * Amounts are euros. `propertyNet` is the 500.000 home after its Kredit.
 * `debts` is the active standalone loan. The inactive 15.000 loan is zero.
 */
export type DemoExpectedTotals = {
  householdId: "family";
  netWorthBefore: number;
  netWorth: number;
  netWorthDelta: number;
  propertyNet: number;
  debts: number;
  restschuld: number;
};

export type DemoHolding = {
  id: string;
  householdId: DemoHouseholdId;
  accountSlug: string;
  symbol: string;
  name: string;
  assetClass: DemoAssetClass;
  currency: string;
  quantity: string;
  lastPrice: string | null;
  priceUpdatedAt: string | null;
  quote: DemoQuoteState;
  pricingTicker: string | null;
  coingeckoId: string | null;
};

export type DemoTransaction = {
  id: string;
  householdId: DemoHouseholdId;
  accountSlug: string;
  symbol: string;
  transactionType: DemoTransactionType;
  quantity: string;
  price: string | null;
  amount: string;
  amountEur: string;
  fee: string;
  currency: string;
  transactionDate: string;
};

export type DemoBudgetEntry = {
  id: string;
  householdId: DemoHouseholdId;
  year: number;
  month: number;
  category: string;
  flow: "expense" | "income";
  planned: string;
};

export type DemoActual = {
  id: string;
  key: string;
  householdId: DemoHouseholdId;
  accountSlug: string;
  date: string;
  amount: string;
  flow: "expense" | "income";
  category: string;
  cleared: boolean;
  transferPairKey: string | null;
  splitRole: "identity" | "leg" | null;
  splitParentKey: string | null;
  contractSlug: string | null;
};

export type DemoContract = {
  id: string;
  householdId: DemoHouseholdId;
  slug: string;
  displayName: string;
  kind: string;
  cadence: string;
  currency: string;
  linkedLoanSlug: string | null;
  monthlyEquivalent: string;
};

export type DemoRule = {
  id: string;
  householdId: DemoHouseholdId;
  payeeContains: string;
  category: string;
  flow: "expense" | "income";
  contractSlug: string | null;
};

export type DemoStatement = {
  id: string;
  householdId: DemoHouseholdId;
  accountSlug: string;
  periodStart: string;
  periodEnd: string;
  openingBalance: string;
  closingBalance: string;
  integrityStatus: "balanced" | "gap" | "unknown";
};

export type DemoReceipt = {
  matchId: string;
  householdId: DemoHouseholdId;
  actualKey: string;
  sourceHash: string;
  lines: Array<{ id: string; title: string; amount: string }>;
};

export type DemoAisConnection = {
  id: string;
  householdId: DemoHouseholdId;
  accountSlug: string;
  provider: "finapi";
  institutionId: string;
  institutionName: string;
  requisitionId: string;
  status: "pending" | "linked" | "expired" | "error" | "revoked";
  ibanMasked: string;
  remoteKind: string;
};

export type DemoBrokerConnection = {
  id: string;
  householdId: DemoHouseholdId;
  accountSlug: string;
  kind: "ibkr" | "etoro" | "wealthapi" | "btc_watch";
  /** Literal placeholder. Never a real key, zpub, or vendor token. */
  secretPlaceholder: "demo-rejected-key";
  status: string;
};

export type DemoCreditEntry = {
  householdId: DemoHouseholdId;
  /** Email of the member the row is billed to. */
  userEmail: string;
  task: string;
  weight: number;
  count: number;
  period: "current" | "previous";
};

export type DemoAumSnapshot = {
  id: string;
  householdId: DemoHouseholdId;
  snapshotDate: string;
  totalAum: string;
};

export type DemoYearEnd = {
  id: string;
  householdId: DemoHouseholdId;
  year: number;
  asOfDate: string;
  totalAum: string;
};

export type DemoWatchItem = {
  id: string;
  householdId: DemoHouseholdId;
  symbol: string;
  assetClass: DemoAssetClass;
  quote: DemoQuoteState;
};

export type DemoAlert = {
  id: string;
  householdId: DemoHouseholdId;
  symbol: string;
  alertType: "price_above" | "price_below";
  threshold: string;
  armed: boolean;
  triggeredAt: string | null;
};

export type DemoMomentum = {
  id: string;
  householdId: DemoHouseholdId;
  symbol: string;
  assetClass: DemoAssetClass;
  signal: "strong" | "neutral" | "weak";
  compositeScore: string;
};

export type DemoGate = {
  feature: string;
  scenarioId: DemoScenarioId;
  householdId: DemoHouseholdId;
  allowed: boolean;
};

export type DemoDataset = {
  version: number;
  clock: string;
  households: DemoHousehold[];
  users: DemoUser[];
  invites: DemoInvite[];
  accounts: DemoAccount[];
  expectedTotals: DemoExpectedTotals;
  holdings: DemoHolding[];
  transactions: DemoTransaction[];
  budgetEntries: DemoBudgetEntry[];
  actuals: DemoActual[];
  contracts: DemoContract[];
  rules: DemoRule[];
  statements: DemoStatement[];
  receipts: DemoReceipt[];
  ais: DemoAisConnection[];
  brokers: DemoBrokerConnection[];
  credits: DemoCreditEntry[];
  aumSnapshots: DemoAumSnapshot[];
  yearEnd: DemoYearEnd[];
  watchlist: DemoWatchItem[];
  alerts: DemoAlert[];
  momentum: DemoMomentum[];
  gates: DemoGate[];
};
