import { jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { users } from "./auth-schema";

/**
 * Website contact form (`www` /contact). Not a captain account.
 * Owner/service connection only — revoked from captain_app, FORCE RLS, no policies.
 */
export const contactInquiries = pgTable("contact_inquiries", {
  id: uuid("id").primaryKey().defaultRandom(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  locale: text("locale").notNull(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  topic: text("topic").notNull(),
  whereId: text("where_id"),
  planId: text("plan_id"),
  message: text("message").notNull(),
  screenshotData: text("screenshot_data"),
  status: text("status").notNull().default("new"),
  internalNote: text("internal_note"),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  resolvedBy: uuid("resolved_by").references(() => users.id, {
    onDelete: "set null",
  }),
  ipHash: text("ip_hash"),
  userAgent: text("user_agent"),
  confirmationSentAt: timestamp("confirmation_sent_at", {
    withTimezone: true,
  }),
  replies: jsonb("replies").notNull().default([]),
});
