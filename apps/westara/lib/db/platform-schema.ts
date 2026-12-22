import {
  boolean,
  date,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./auth-schema";
import { households } from "./domain-schema";

/** Global SaaS budget taxonomy overrides — owner connection only. */
export const platformBudgetSettings = pgTable("platform_budget_settings", {
  id: text("id").primaryKey().default("default"),
  categoryOverrides: jsonb("category_overrides").notNull().default([]),
  /** off | householdOptIn | all. Stored only until subcategories ship to captains. */
  subcategoryRollout: text("subcategory_rollout").notNull().default("off"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedBy: uuid("updated_by").references(() => users.id, {
    onDelete: "set null",
  }),
});

/**
 * Platform AI model routing — Ops-configurable defaults, task models, aliases.
 * Owner connection only (withOwnerDb). No API secrets.
 */
export const platformAiSettings = pgTable("platform_ai_settings", {
  id: text("id").primaryKey().default("default"),
  routing: jsonb("routing").notNull().default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedBy: uuid("updated_by").references(() => users.id, {
    onDelete: "set null",
  }),
});

/**
 * Day-0 starter account seed policy — Marketing Ops.
 * Owner connection only (withOwnerDb). No secrets.
 * Default off: empty Accounts unless Ops turns a preset on.
 */
export const platformOnboardingSettings = pgTable(
  "platform_onboarding_settings",
  {
    id: text("id").primaryKey().default("default"),
    starterShells: text("starter_shells").notNull().default("off"),
    matchFocus: boolean("match_focus").notNull().default(true),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedBy: uuid("updated_by").references(() => users.id, {
      onDelete: "set null",
    }),
  },
);

/**
 * Getting started header chrome window — Marketing Ops.
 * Keep setup beacon for N days after first product entry even if checklist done.
 */
export const platformActivationSettings = pgTable(
  "platform_activation_settings",
  {
    id: text("id").primaryKey().default("default"),
    gettingStartedChromeDays: integer("getting_started_chrome_days")
      .notNull()
      .default(100),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedBy: uuid("updated_by").references(() => users.id, {
      onDelete: "set null",
    }),
  },
);

/**
 * Public legal operator identity — Ops-editable, consumed by emails + marketing.
 * Owner connection only. No secrets.
 */
export const platformLegalOperator = pgTable("platform_legal_operator", {
  id: text("id").primaryKey().default("default"),
  payload: jsonb("payload").notNull().default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedBy: uuid("updated_by").references(() => users.id, {
    onDelete: "set null",
  }),
});

/**
 * Platform runtime policy — Ops feature flags, billing knobs, BTC watch limits.
 * Owner connection only. No API secrets (those stay in env / Vercel).
 */
export const platformRuntimeSettings = pgTable("platform_runtime_settings", {
  id: text("id").primaryKey().default("default"),
  flags: jsonb("flags").notNull().default({}),
  billing: jsonb("billing").notNull().default({}),
  btcWatch: jsonb("btc_watch").notNull().default({}),
  connectors: jsonb("connectors").notNull().default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedBy: uuid("updated_by").references(() => users.id, {
    onDelete: "set null",
  }),
});

/**
 * Product funnel login days. Household id and the Europe/Berlin calendar
 * day only — no user id, IP, session token, or referrer.
 * Owner/service writes on sign-in. Ops reads aggregates.
 */
export const householdLoginDays = pgTable(
  "household_login_days",
  {
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
  },
  (t) => [primaryKey({ columns: [t.householdId, t.day] })],
);

/**
 * Auth conversion daily rollups — outcomes only, no PII.
 * Owner/service writes (login/register/verify); Ops reads for cockpit pulse.
 */
export const authFunnelDaily = pgTable(
  "auth_funnel_daily",
  {
    day: date("day").notNull(),
    event: text("event").notNull(),
    layout: text("layout").notNull().default("v2-density-split"),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.event, t.layout] })],
);
