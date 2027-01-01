/**
 * Service-only tables that `captain_app` must never read or write.
 * Superset of every table whose latest migration statement revokes
 * `captain_app` (a later GRANT drops it). Asserted by
 * captain-app-revoked-tables.test.ts.
 */
export const CAPTAIN_APP_REVOKED_TABLES = [
  "auth_funnel_daily",
  // 0182 revoked these. 0185 granted them back. 0186 revokes the oauth
  // tables again (service role only). mcp_audit_log is not in this list:
  // captain_app keeps SELECT, tightened below.
  "mcp_oauth_clients",
  "mcp_oauth_grants",
  "mcp_oauth_tokens",
  "billing_stripe_events",
  "billing_btcpay_events",
  "billing_campaigns",
  "billing_donation_events_archive",
  "billing_offers",
  "household_billing_archive",
  "staff_roles",
  "staff_mfa",
  "staff_mfa_recovery_codes",
  "staff_feedback_alerts",
  "staff_feedback_alert_deliveries",
  "staff_sso_links",
  "platform_ai_settings",
  "platform_budget_settings",
  "platform_onboarding_settings",
  "platform_runtime_settings",
  "platform_activation_settings",
  "platform_legal_operator",
  "captain_totp",
  "captain_totp_recovery_codes",
  "captain_passkeys",
  "contact_inquiries",
  "help_public_votes",
  "contract_requests",
  "contract_cancellations",
  "cancellation_confirm_tokens",
  "contract_support_links",
  "support_privacy_log",
  "support_ticket_messages",
  "support_tickets",
  "household_login_days",
  "referral_codes",
  "referral_attributions",
  "referral_oauth_pending",
  "referral_signup_counts",
] as const;

/**
 * Tables where captain_app may SELECT and nothing else.
 * Provision and CI grant every table first, then revoke writes here.
 * mcp_audit_log has no captain_app insert, so its identity sequence is revoked too.
 */
export const CAPTAIN_APP_SELECT_ONLY_TABLES = ["mcp_audit_log"] as const;
