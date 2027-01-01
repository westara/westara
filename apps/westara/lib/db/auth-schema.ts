import {
  boolean,
  char,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { userOwnedPolicies } from "./rls";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name"),
  email: text("email").notNull().unique(),
  emailVerified: timestamp("email_verified", { mode: "date" }),
  /**
   * True only after `verifyEmailToken` consumes a real verification link.
   * Null when the address was marked verified without that click.
   */
  emailVerifiedByLink: boolean("email_verified_by_link"),
  image: text("image"),
  /** bcrypt hash for email + password sign-in */
  passwordHash: text("password_hash"),
  /** Bumped on credential change to invalidate outstanding JWT sessions. */
  tokenVersion: integer("token_version").notNull().default(0),
  /** Updated on every successful sign-in — ops support "last active". */
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
});

export const accountsAuth = pgTable(
  "accounts_auth",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state"),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.provider, t.providerAccountId] }),
  }),
);

export const sessions = pgTable("sessions", {
  sessionToken: text("session_token").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expires: timestamp("expires", { mode: "date" }).notNull(),
});

export const verificationTokens = pgTable(
  "verification_tokens",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: timestamp("expires", { mode: "date" }).notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.identifier, t.token] }),
  }),
);

export const profiles = pgTable(
  "profiles",
  {
    id: uuid("id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    displayName: text("display_name").notNull().default(""),
    baseCurrency: char("base_currency", { length: 3 }).notNull().default("EUR"),
    timezone: text("timezone").notNull().default("Europe/Berlin"),
    costBasisMethod: text("cost_basis_method").notNull().default("fifo"),
    onboardingCompletedAt: timestamp("onboarding_completed_at", {
      withTimezone: true,
    }),
    /** Last completed onboarding wizard step — server-persisted for ops support. */
    onboardingLastStep: text("onboarding_last_step"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [...userOwnedPolicies(t.id)],
).enableRLS();

export const userSettings = pgTable(
  "user_settings",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => profiles.id, { onDelete: "cascade" }),
    momentumWeights: jsonb("momentum_weights")
      .notNull()
      .default({ rsi: 0.3, macd: 0.3, strength_52w: 0.4 }),
    alertEmail: boolean("alert_email").default(false),
    bridgeQuietMode: boolean("bridge_quiet_mode").notNull().default(true),
    /** Retired. The Übersicht offer creates the wallet. Column kept. */
    cashWalletAutoCreate: boolean("cash_wallet_auto_create")
      .notNull()
      .default(true),
    /** Portemonnaie: book withdrawals / split rest as system "cash_spent". */
    cashAutoCategory: boolean("cash_auto_category").notNull().default(false),
    /** Portemonnaie: Giro deposits reduce the wallet (SPEC Q3, default off). */
    cashMirrorGiroDeposits: boolean("cash_mirror_giro_deposits")
      .notNull()
      .default(false),
    /** Retired. The cash-page groups report was removed. Column kept. */
    netWorthViewGroups: boolean("net_worth_view_groups")
      .notNull()
      .default(false),
    captainFocus: text("captain_focus").notNull().default("unified"),
    theme: text("theme").default("system"),
    locale: text("locale").notNull().default("en"),
    aiModelOverride: text("ai_model_override"),
    xaiApiKey: text("xai_api_key"),
    polygonApiKey: text("polygon_api_key"),
    finnhubApiKey: text("finnhub_api_key"),
    coingeckoApiKey: text("coingecko_api_key"),
    onboardingIntent: text("onboarding_intent"),
    budgetCustomCategories: jsonb("budget_custom_categories")
      .notNull()
      .default([]),
    householdWelcomeDismissed: jsonb("household_welcome_dismissed")
      .$type<string[]>()
      .notNull()
      .default([]),
    /** Needles already offered as Autopilot starter rules (including deleted). */
    budgetRulesStarterOffered: jsonb("budget_rules_starter_offered")
      .$type<string[]>()
      .notNull()
      .default([]),
    /**
     * Account-pair keys hidden from Umbuchungen prüfen until `until` (YYYY-MM-DD).
     * UUIDs only. No IBAN, payee, or amount.
     */
    ownTransferDismissals: jsonb("own_transfer_dismissals")
      .$type<{ pairKey: string; until: string }[]>()
      .notNull()
      .default([]),
    /**
     * Illiquid-assets module. Column default off.
     * Entering app focus Vermögen (`portfolio`) turns it on.
     * Actor's own row only.
     */
    illiquidEnabled: boolean("illiquid_enabled").notNull().default(false),
    /** Household contracts module. Default off. Actor's own row only. */
    contractsEnabled: boolean("contracts_enabled").notNull().default(false),
    /**
     * Art. 21 objection to automatic AI insights (self-service). Checked for
     * every member in scope; the household Ops switch still wins.
     */
    aiAutoInsightsOff: boolean("ai_auto_insights_off").notNull().default(false),
    /** Set when switched off, cleared when switched back on. */
    aiAutoInsightsOffAt: timestamp("ai_auto_insights_off_at", {
      withTimezone: true,
    }),
    /** Einrichten closed on this captain. Syncs across devices. */
    setupDismissedAt: timestamp("setup_dismissed_at", { withTimezone: true }),
    /** Finish card already shown once. */
    setupCompletionSeenAt: timestamp("setup_completion_seen_at", {
      withTimezone: true,
    }),
    /** First time every core Einrichten step was done. */
    setupCoreCompletedAt: timestamp("setup_core_completed_at", {
      withTimezone: true,
    }),
    /** Card rendered while a core step was still open. */
    setupCardSeenAt: timestamp("setup_card_seen_at", { withTimezone: true }),
    /** Reopens from the menu, ⌘K, or the header ring after dismiss. */
    setupReopenCount: integer("setup_reopen_count").notNull().default(0),
    /** Core or optional step ids whose primary action was clicked. */
    setupCtaSteps: jsonb("setup_cta_steps")
      .$type<string[]>()
      .notNull()
      .default([]),
    /** Step ids put off with „Später“. Null until first stored. */
    setupSkippedSteps: jsonb("setup_skipped_steps").$type<string[]>(),
    /** Note before the Solo signup trial ends, closed by this captain. */
    signupTrialReminderDismissedAt: timestamp(
      "signup_trial_reminder_dismissed_at",
      { withTimezone: true },
    ),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [...userOwnedPolicies(t.userId)],
).enableRLS();

/**
 * First-party marketing attribution from public signup (`?plan=&source=&ref=&code=`).
 * One row per user — written at register (service DB), read at checkout.
 */
export const signupAttributions = pgTable(
  "signup_attributions",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => profiles.id, { onDelete: "cascade" }),
    plan: text("plan"),
    source: text("source"),
    ref: text("ref"),
    code: text("code"),
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    utmContent: text("utm_content"),
    utmTerm: text("utm_term"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [...userOwnedPolicies(t.userId)],
).enableRLS();
