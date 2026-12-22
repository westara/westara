import { pgEnum } from "drizzle-orm/pg-core";

export const accountTypeEnum = pgEnum("account_type", [
  "bank_cash",
  "credit_card",
  "bank_portfolio",
  "btc_wallet",
  "btc_exchange",
  "loan",
  "membership",
  "other",
  "home",
  "property",
  "vehicle",
  "valuable",
  "receivable",
]);

export const assetClassEnum = pgEnum("asset_class", [
  "bitcoin",
  "us_equity",
  "eu_equity",
  "etf",
  "cash",
  "other",
]);

export const transactionTypeEnum = pgEnum("transaction_type", [
  "buy",
  "sell",
  "dividend",
  "transfer_in",
  "transfer_out",
  "stock_split",
  "fee",
  "opening_balance",
]);

export const importStatusEnum = pgEnum("import_status", [
  "pending",
  "parsing",
  "validating",
  "importing",
  "completed",
  "failed",
]);

export const momentumSignalEnum = pgEnum("momentum_signal", [
  "strong",
  "neutral",
  "weak",
]);

export const alertTypeEnum = pgEnum("alert_type", [
  "price_above",
  "price_below",
  "score_above",
  "score_below",
  "aum_change",
]);

export const connectionStatusEnum = pgEnum("connection_status", [
  "manual",
  "connected",
  "error",
  "disconnected",
]);

export const accountAttributionEnum = pgEnum("account_attribution", [
  "unassigned",
  "mine",
  "joint",
  "partner",
]);
