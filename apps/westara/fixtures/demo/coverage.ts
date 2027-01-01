import type { FeatureKey } from "@captain/entitlements-shared";

import type {
  DemoAccountType,
  DemoScenarioId,
  DemoTransactionType,
} from "./types";

/**
 * Every product feature key must point at a scenario.
 * A new `FEATURE_KEYS` entry without a row fails the coverage test.
 */
export const FEATURE_SCENARIO = {
  ai_insights: "ai-credits",
  ai_chat: "ai-credits",
  advanced_reports: "morning",
  momentum_radar: "fleet",
  priority_price_refresh: "quotes",
  household_invites: "gates",
  budget_intelligence: "budget-plan",
  bank_open_banking: "ais",
  data_export: "import-workbook",
  household_contracts: "contracts",
  two_factor: "two-factor",
  receivables: "accounts",
  illiquid_assets: "illiquid",
} as const satisfies Record<FeatureKey, DemoScenarioId>;

/** Every `account_type` enum value must point at a scenario. */
export const ACCOUNT_TYPE_SCENARIO = {
  bank_cash: "accounts",
  bank_portfolio: "accounts",
  btc_wallet: "brokers-btc",
  btc_exchange: "brokers-btc",
  loan: "illiquid",
  membership: "accounts",
  other: "accounts",
  home: "illiquid",
  property: "illiquid",
  vehicle: "illiquid",
  valuable: "illiquid",
  receivable: "accounts",
  credit_card: "accounts",
} as const satisfies Record<DemoAccountType, DemoScenarioId>;

/** Every `transaction_type` enum value must point at a scenario. */
export const TRANSACTION_TYPE_SCENARIO = {
  buy: "logbook",
  sell: "logbook",
  dividend: "logbook",
  transfer_in: "logbook",
  transfer_out: "logbook",
  stock_split: "logbook",
  fee: "logbook",
  opening_balance: "logbook",
} as const satisfies Record<DemoTransactionType, DemoScenarioId>;
