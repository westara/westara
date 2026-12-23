import type { ShowcasePlan } from "./showcase-tenant-plan";

/** DB table -> plan.counts key, checked after a Showcase seed write. */
export const SHOWCASE_WRITTEN_COUNT_TABLES: readonly (readonly [
  string,
  keyof ShowcasePlan["counts"],
])[] = [
  ["accounts", "accounts"],
  ["watchlist", "watchlist"],
  ["alerts", "alerts"],
  ["holdings", "holdings"],
  ["transactions", "transactions"],
  ["budget_entries", "budget_entries"],
  ["budget_transactions", "budget_transactions"],
  ["budget_rules", "budget_rules"],
  ["household_contracts", "contracts"],
  ["account_statements", "account_statements"],
  ["aum_snapshots", "aum_snapshots"],
  ["year_end_aum", "year_end_aum"],
  ["savings_goals", "goals"],
  ["cash_wallet_links", "cash_wallet_links"],
  ["import_jobs", "import_jobs"],
  ["ai_conversations", "ai_conversations"],
];
