/**
 * Every table with user_id or household_id is either read by the Datenexport
 * or listed here with a reason. `query` is a snippet that data-export.ts must
 * contain (included) or must not contain (excluded).
 */

export type DataExportTable =
  | { table: string; kind: "include"; query: string }
  | { table: string; kind: "exclude"; query: string; reason: string };

export const DATA_EXPORT_TABLES: readonly DataExportTable[] = [
  { table: "users", kind: "include", query: ".from(users)" },
  { table: "profiles", kind: "include", query: ".from(profiles)" },
  { table: "user_settings", kind: "include", query: ".from(userSettings)" },
  {
    table: "signup_attributions",
    kind: "include",
    query: ".from(signupAttributions)",
  },
  { table: "households", kind: "include", query: ".from(households)" },
  {
    table: "household_members",
    kind: "include",
    query: ".from(householdMembers)",
  },
  {
    table: "household_membership_history",
    kind: "exclude",
    query: ".from(householdMembershipHistory)",
    reason:
      "Closed membership windows that keep Family AI-pool charges after a captain leaves. The live membership is household_members, which the export already includes.",
  },
  {
    table: "household_invites",
    kind: "include",
    query: ".from(householdInvites)",
  },
  { table: "accounts", kind: "include", query: ".from(accounts)" },
  {
    table: "user_instruments",
    kind: "include",
    query: ".from(userInstruments)",
  },
  { table: "holdings", kind: "include", query: ".from(holdings)" },
  {
    table: "statement_sleeves",
    kind: "include",
    query: ".from(statementSleeves)",
  },
  {
    table: "statement_marks",
    kind: "include",
    query: ".from(statementMarks)",
  },
  { table: "transactions", kind: "include", query: ".from(transactions)" },
  {
    table: "closed_positions_legacy",
    kind: "include",
    query: ".from(closedPositionsLegacy)",
  },
  {
    table: "dividends_legacy",
    kind: "include",
    query: ".from(dividendsLegacy)",
  },
  {
    table: "bank_ais_connections",
    kind: "include",
    query: ".from(bankAisConnections)",
  },
  {
    table: "ais_import_wipe_batches",
    kind: "include",
    query: ".from(aisImportWipeBatches)",
  },
  {
    table: "account_merge_batches",
    kind: "include",
    query: ".from(accountMergeBatches)",
  },
  {
    table: "receivable_terms",
    kind: "include",
    query: ".from(receivableTerms)",
  },
  {
    table: "receivable_events",
    kind: "include",
    query: ".from(receivableEvents)",
  },
  {
    table: "receivable_match_rejects",
    kind: "include",
    query: ".from(receivableMatchRejects)",
  },
  {
    table: "btc_watch_connections",
    kind: "include",
    query: ".from(btcWatchConnections)",
  },
  {
    table: "etoro_connect_connections",
    kind: "include",
    query: ".from(etoroConnectConnections)",
  },
  {
    table: "etoro_connect_cash_accounts",
    kind: "include",
    query: ".from(etoroConnectCashAccounts)",
  },
  {
    table: "wealthapi_connect_connections",
    kind: "include",
    query: ".from(wealthapiConnectConnections)",
  },
  {
    table: "wealthapi_connect_cash_accounts",
    kind: "include",
    query: ".from(wealthapiConnectCashAccounts)",
  },
  {
    table: "ibkr_connect_connections",
    kind: "include",
    query: ".from(ibkrConnectConnections)",
  },
  {
    table: "ibkr_connect_cash_accounts",
    kind: "include",
    query: ".from(ibkrConnectCashAccounts)",
  },
  {
    table: "account_statements",
    kind: "include",
    query: ".from(accountStatements)",
  },
  {
    table: "household_contracts",
    kind: "include",
    query: ".from(householdContracts)",
  },
  {
    table: "budget_transactions",
    kind: "include",
    query: ".from(budgetTransactions)",
  },
  {
    table: "budget_receipt_matches",
    kind: "include",
    query: ".from(budgetReceiptMatches)",
  },
  {
    table: "budget_receipt_lines",
    kind: "include",
    query: ".from(budgetReceiptLines)",
  },
  { table: "budget_rules", kind: "include", query: ".from(budgetRules)" },
  { table: "budget_entries", kind: "include", query: ".from(budgetEntries)" },
  { table: "savings_goals", kind: "include", query: ".from(savingsGoals)" },
  {
    table: "savings_goal_accounts",
    kind: "include",
    query: ".from(savingsGoalAccounts)",
  },
  {
    table: "momentum_signals",
    kind: "include",
    query: ".from(momentumSignals)",
  },
  { table: "aum_snapshots", kind: "include", query: ".from(aumSnapshots)" },
  { table: "alerts", kind: "include", query: ".from(alerts)" },
  { table: "watchlist", kind: "include", query: ".from(watchlist)" },
  {
    table: "watchlist_stock_scans",
    kind: "include",
    query: ".from(watchlistStockScans)",
  },
  { table: "import_jobs", kind: "include", query: ".from(importJobs)" },
  {
    table: "ai_conversations",
    kind: "include",
    query: ".from(aiConversations)",
  },
  {
    table: "ai_insights_cache",
    kind: "include",
    query: ".from(aiInsightsCache)",
  },
  {
    table: "overview_insight_states",
    kind: "include",
    query: ".from(overviewInsightStates)",
  },
  { table: "year_end_aum", kind: "include", query: ".from(yearEndAum)" },
  { table: "user_feedback", kind: "include", query: ".from(userFeedback)" },
  {
    table: "help_article_votes",
    kind: "include",
    query: ".from(helpArticleVotes)",
  },
  {
    table: "whats_new_dismissals",
    kind: "include",
    query: ".from(whatsNewDismissals)",
  },
  {
    table: "whats_new_votes",
    kind: "include",
    query: ".from(whatsNewVotes)",
  },
  {
    table: "tradingview_webhook_tokens",
    kind: "exclude",
    query: ".from(tradingviewWebhookTokens)",
    reason:
      "The webhook address is a secret. The export omits the token hash so a download cannot receive new TradingView alerts. Create a new address after restore.",
  },
  {
    table: "tradingview_signals",
    kind: "include",
    query: ".from(tradingviewSignals)",
  },
  { table: "email_consent", kind: "include", query: ".from(emailConsent)" },
  { table: "audit_log", kind: "include", query: ".from(auditLog)" },
  {
    table: "captain_sessions",
    kind: "include",
    query: ".from(captainSessions)",
  },
  {
    table: "captain_security_mail_sends",
    kind: "include",
    query: ".from(captainSecurityMailSends)",
  },
  {
    table: "household_billing",
    kind: "include",
    query: ".from(householdBilling)",
  },
  {
    table: "household_entitlement_overrides",
    kind: "include",
    query: ".from(householdEntitlementOverrides)",
  },
  {
    table: "billing_donation_events",
    kind: "include",
    query: ".from(billingDonationEvents)",
  },
  {
    table: "billing_btcpay_invoices",
    kind: "include",
    query: ".from(billingBtcpayInvoices)",
  },
  {
    table: "billing_stripe_events",
    kind: "exclude",
    query: ".from(billingStripeEvents)",
    reason:
      "Stripe webhook idempotency. The row is a processed event id, not a captain record. The account export already includes household_billing, and a download must not receive Stripe event ids.",
  },
  {
    table: "billing_tax_documents",
    kind: "include",
    query: ".from(billingTaxDocuments)",
  },
  {
    table: "referral_codes",
    kind: "exclude",
    query: ".from(referralCodes)",
    reason:
      "The recommend screen shows the household code. The account export omits it so a download cannot copy another household's link.",
  },
  {
    table: "referral_attributions",
    kind: "exclude",
    query: ".from(referralAttributions)",
    reason:
      "An attribution names both households. The export omits it so a download cannot reveal who signed up. The screen shows only the count.",
  },
  {
    table: "referral_reward_months",
    kind: "exclude",
    query: ".from(referralRewardMonths)",
    reason:
      "The referral reward ledger counts the free months a household received. The screen shows the count, so the export does not copy the row.",
  },
  {
    table: "contract_cancellations",
    kind: "exclude",
    query: ".from(contractCancellations)",
    reason:
      "Public §312k intake matched by email. A row can name a household the sender does not own, so the account export does not dump it.",
  },
  { table: "captain_totp", kind: "include", query: ".from(captainTotp)" },
  // Name and dates. Credential id and public key are left out: they name the
  // device's key and open nothing for the person who downloads the file.
  {
    table: "captain_passkeys",
    kind: "include",
    query: ".from(captainPasskeys)",
  },
  {
    table: "accounts_auth",
    kind: "exclude",
    query: ".from(accountsAuth)",
    reason:
      "NextAuth provider tokens. Row level security is off, so the export does not read this table.",
  },
  {
    table: "sessions",
    kind: "exclude",
    query: ".from(sessions)",
    reason:
      "NextAuth session tokens. Row level security is off. No IP is stored. Sign-in history is captain_sessions.",
  },
  {
    table: "captain_totp_recovery_codes",
    kind: "exclude",
    query: ".from(captainTotpRecoveryCodes)",
    reason: "Recovery code hashes. The export records 2FA on/off only.",
  },
  {
    table: "captain_session_stepup_tokens",
    kind: "exclude",
    query: ".from(captainSessionStepupTokens)",
    reason:
      "Single-use step-up token hashes. Not a copy of the captain's data.",
  },
  {
    table: "staff_roles",
    kind: "exclude",
    query: ".from(staffRoles)",
    reason:
      "Service-only staff role grants. Revoked from the captain database role.",
  },
  {
    table: "staff_mfa",
    kind: "exclude",
    query: ".from(staffMfa)",
    reason:
      "Staff authenticator secrets. Revoked from the captain database role.",
  },
  {
    table: "staff_mfa_recovery_codes",
    kind: "exclude",
    query: ".from(staffMfaRecoveryCodes)",
    reason:
      "Staff recovery code hashes. Revoked from the captain database role.",
  },
  {
    table: "staff_feedback_alerts",
    kind: "exclude",
    query: ".from(staffFeedbackAlerts)",
    reason:
      "Operator alert addresses and confirm tokens. Revoked from the captain database role.",
  },
  {
    table: "staff_feedback_alert_deliveries",
    kind: "exclude",
    query: ".from(staffFeedbackAlertDeliveries)",
    reason: "Operator send log. Revoked from the captain database role.",
  },
  {
    table: "household_login_days",
    kind: "exclude",
    query: ".from(householdLoginDays)",
    reason:
      "Platform login-day counts. No user id and no IP. Revoked from the captain database role.",
  },
  {
    table: "household_billing_archive",
    kind: "exclude",
    query: ".from(householdBillingArchive)",
    reason:
      "Service snapshot taken when a household is deleted. The live plan is household_billing.",
  },
  {
    table: "billing_donation_events_archive",
    kind: "exclude",
    query: ".from(billingDonationEventsArchive)",
    reason:
      "Service snapshot of donation rows after household deletion. Live rows are billing_donation_events.",
  },
];
