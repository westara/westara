/**
 * Types for the Familie Sommer showcase book.
 */

import type { buildAumSnapshotBreakdown } from "@/lib/captain/reports/aum-snapshot-breakdown-shared";

import type { HoldingSeed, ShowcasePersonKey } from "./showcase-tenant-config";

export type ShowcaseFlow = "income" | "expense";

export type ShowcaseAccount = {
  key: string;
  id: string;
  owner: ShowcasePersonKey;
  name: string;
  slug: string;
  accountType: string;
  attribution: "mine" | "joint" | "partner";
  ownerLabel: string;
  institutionName: string | null;
  network: string | null;
  ibanLast4: string | null;
  /** Full IBAN is not persisted. Present only so tests can validate it. */
  ibanFull: string | null;
  savingsAccount: boolean;
  isPortemonnaie: boolean;
  includeInTotal: boolean;
  yourValueCents: number | null;
  remainingPrincipalCents: number | null;
  linkedLoanKey: string | null;
  illiquidMeta: { livingSpaceM2: number } | null;
  /** Target UI balance in cents. Null for depots and wallets priced by holdings. */
  endingCents: number | null;
  openingCents: number | null;
  sortOrder: number;
};

export type ShowcaseHolding = {
  key: string;
  id: string;
  accountKey: string;
  owner: ShowcasePersonKey;
  instrumentId: string;
  name: string;
  symbol: string;
  isin: string | null;
  pricingTicker: string | null;
  coingeckoId: string | null;
  assetClass: HoldingSeed["assetClass"];
  quoteMode: HoldingSeed["quoteMode"];
  quantity: number;
  price: number;
  valueCents: number;
  costCents: number;
};

export type ShowcaseBooking = {
  id: string;
  owner: ShowcasePersonKey;
  accountKey: string;
  date: string;
  payee: string;
  cents: number;
  flow: ShowcaseFlow;
  category: string;
  contractKey: string | null;
  transferPairId: string | null;
};

export type ShowcaseLog = {
  id: string;
  owner: ShowcasePersonKey;
  accountKey: string;
  symbol: string;
  name: string;
  transactionType: "buy" | "sell" | "dividend" | "opening_balance";
  date: string;
  quantity: number;
  price: number | null;
  amountCents: number;
};

export type ShowcaseContract = {
  key: string;
  id: string;
  owner: ShowcasePersonKey;
  name: string;
  category: string;
  kind: string;
  cadence: "monthly" | "quarterly" | "yearly";
  status: "active" | "paused" | "ended";
  cents: number;
  accountKey: string;
  linkedLoanKey: string | null;
};

export type ShowcaseEntry = {
  id: string;
  owner: ShowcasePersonKey;
  year: number;
  month: number;
  category: string;
  flow: ShowcaseFlow;
  entryKind: "fixed" | "variable";
  recurrence: "" | "monthly" | "quarterly" | "yearly";
  plannedCents: number;
  actualCents: number;
  notes: string | null;
};

export type ShowcaseRule = {
  id: string;
  owner: ShowcasePersonKey;
  payeeContains: string;
  normalizedPattern: string;
  category: string;
  flow: ShowcaseFlow;
  amountMinCents: number | null;
  amountMaxCents: number | null;
};

export type ShowcaseStatement = {
  id: string;
  owner: ShowcasePersonKey;
  accountKey: string;
  openingCents: number;
  closingCents: number;
  signedCents: number;
  txCount: number;
};

export type ShowcaseGoal = {
  id: string;
  owner: ShowcasePersonKey;
  accountKey: string;
  name: string;
  targetCents: number;
};

export type ShowcasePerson = {
  key: ShowcasePersonKey;
  id: string;
  email: string;
  name: string;
  role: "owner" | "member" | "viewer";
  login: boolean;
};

export type ShowcaseCashLink = {
  id: string;
  owner: ShowcasePersonKey;
  bankKey: string;
  walletKey: string;
  applyFrom: string;
};

export type ShowcaseSnapshot = {
  id: string;
  owner: ShowcasePersonKey;
  date: string;
  totalCents: number;
  cashCents: number;
  investedCents: number;
  positionCount: number;
  btcWeight: number;
  breakdown: ReturnType<typeof buildAumSnapshotBreakdown>;
};

export type ShowcaseYearEndAum = {
  id: string;
  owner: ShowcasePersonKey;
  year: number;
  asOfDate: string;
  totalAumCents: number;
  stocksCents: number;
  btcCents: number;
  cashCents: number;
  taxRefundCents: number;
  btcWeightPct: number;
  notes: string;
};

export type ShowcaseWatch = {
  id: string;
  owner: ShowcasePersonKey;
  symbol: string;
  assetClass: "eu_equity" | "etf" | "us_equity" | "bitcoin";
  notes: string;
};

export type ShowcaseAlert = {
  id: string;
  owner: ShowcasePersonKey;
  symbol: string;
  alertType:
    | "price_above"
    | "price_below"
    | "score_above"
    | "score_below"
    | "aum_change";
  threshold: string;
};

/** Completed bank-file import. Shown on the Import page history. */
export type ShowcaseImportJob = {
  id: string;
  owner: ShowcasePersonKey;
  filename: string;
  status: "completed";
  rowsTotal: number;
  rowsImported: number;
  startedAt: string;
  completedAt: string;
};

export type ShowcaseAiMessage = {
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  householdScope: boolean;
};

/** One KI-Chat thread. Messages live as jsonb on the row. */
export type ShowcaseAiConversation = {
  id: string;
  owner: ShowcasePersonKey;
  title: string;
  messages: ShowcaseAiMessage[];
  createdAt: string;
  updatedAt: string;
};

/** One billed `ai_chat` audit row for the current UTC month. */
export type ShowcaseAiCredit = {
  owner: ShowcasePersonKey;
  billedCredits: number;
  createdAt: string;
  householdId: string;
};

export type ShowcasePlan = {
  salaryFullTime: string;
  salaryPartTime: string;
  variableScale: number;
  netWorthCents: number;
  holdingsCents: number;
  cashAndBausparCents: number;
  mortgageCents: number;
  sachwerteCents: number;
  savingsRate: number;
  householdId: string;
  people: ShowcasePerson[];
  cashLinks: ShowcaseCashLink[];
  accounts: ShowcaseAccount[];
  holdings: ShowcaseHolding[];
  bookings: ShowcaseBooking[];
  logbook: ShowcaseLog[];
  contracts: ShowcaseContract[];
  entries: ShowcaseEntry[];
  rules: ShowcaseRule[];
  statements: ShowcaseStatement[];
  goals: ShowcaseGoal[];
  snapshots: ShowcaseSnapshot[];
  yearEndAum: ShowcaseYearEndAum[];
  watchlist: ShowcaseWatch[];
  alerts: ShowcaseAlert[];
  importJobs: ShowcaseImportJob[];
  aiConversations: ShowcaseAiConversation[];
  /** Family-pool `ai_chat` rows dated at `priceMarkedAt`. */
  aiCredits: ShowcaseAiCredit[];
  /** Seed clock for holding marks. Inside the live window at build time. */
  priceMarkedAt: string;
  memberViews: Record<
    ShowcasePersonKey,
    {
      accounts: number;
      bookings: number;
      holdings: number;
      investedCents: number;
    }
  >;
  counts: Record<string, number>;
};
