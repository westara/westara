import {
  boolean,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./auth-schema";

/** Platform staff roles — no RLS; service/owner connection only. */
export const staffRoles = pgTable(
  "staff_roles",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    grantedAt: timestamp("granted_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    grantedBy: uuid("granted_by").references(() => users.id, {
      onDelete: "set null",
    }),
    note: text("note"),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.role] })],
);

/** TOTP MFA for staff accounts — service connection only. */
export const staffMfa = pgTable("staff_mfa", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  secretEnc: text("secret_enc").notNull(),
  enabledAt: timestamp("enabled_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/** Single-use MFA recovery codes (bcrypt hashes) — service connection only. */
export const staffMfaRecoveryCodes = pgTable(
  "staff_mfa_recovery_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    codeHash: text("code_hash").notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("staff_mfa_recovery_codes_user_id_idx").on(t.userId)],
);

/**
 * Per-operator feedback alerts. Service/owner only.
 * `whatsapp_e164` is set only after the operator confirms that number.
 */
export const staffFeedbackAlerts = pgTable("staff_feedback_alerts", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  emailEnabled: boolean("email_enabled").notNull().default(false),
  whatsappE164: text("whatsapp_e164"),
  whatsappOptInAt: timestamp("whatsapp_opt_in_at", { withTimezone: true }),
  whatsappPendingE164: text("whatsapp_pending_e164"),
  whatsappConfirmTokenHash: text("whatsapp_confirm_token_hash"),
  whatsappConfirmExpiresAt: timestamp("whatsapp_confirm_expires_at", {
    withTimezone: true,
  }),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/** At most one send per feedback row, operator, and channel. */
export const staffFeedbackAlertDeliveries = pgTable(
  "staff_feedback_alert_deliveries",
  {
    feedbackId: uuid("feedback_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    channel: text("channel").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.feedbackId, t.userId, t.channel] })],
);
