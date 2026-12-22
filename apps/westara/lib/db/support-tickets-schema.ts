import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./auth-schema";
import { households } from "./domain-schema";

/**
 * Support tickets ("Hilfe & Kontakt", slim port of PR #24): in-app form for
 * signed-in users, listed at `/ops/support`. Service/owner connection only
 * (PII, cross-tenant): migration 0173 revokes `captain_app`, forces RLS.
 */
export const supportTickets = pgTable(
  "support_tickets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** `W-<n>` from `support_ticket_ref_seq` (collision-free, gaps allowed). */
    ref: text("ref")
      .notNull()
      .default(sql`('W-' || nextval('support_ticket_ref_seq')::text)`),
    /** open | waiting | closed | spam */
    status: text("status").notNull().default("open"),
    /** S0–S3, set by Support at triage. */
    severity: text("severity"),
    /** question | bug | billing | privacy | feature_request | other */
    category: text("category").notNull(),
    /** form | email | in_app (the slim in-app form writes `in_app`). */
    source: text("source").notNull().default("form"),
    subject: text("subject").notNull(),
    email: text("email").notNull(),
    name: text("name"),
    locale: text("locale").notNull().default("de"),
    userId: uuid("user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    householdId: uuid("household_id").references(() => households.id, {
      onDelete: "set null",
    }),
    /** sha256(email|category|subject|message hash|Berlin day). */
    idempotencyKey: text("idempotency_key").notNull(),
    ipHash: text("ip_hash"),
    /** created + 2 Berlin working days. */
    slaDueAt: timestamp("sla_due_at", { withTimezone: true }).notNull(),
    /** First outbound reply — stops the SLA clock. */
    firstReplyAt: timestamp("first_reply_at", { withTimezone: true }),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    confirmationSentAt: timestamp("confirmation_sent_at", {
      withTimezone: true,
    }),
    supportNotifiedAt: timestamp("support_notified_at", {
      withTimezone: true,
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    /** Set when status becomes closed or spam; drives retention. */
    closedAt: timestamp("closed_at", { withTimezone: true }),
    /**
     * Retention horizon after close: 12 months for closed, 30 days for spam.
     * The body purge job is not this column's writer.
     */
    purgeAfter: timestamp("purge_after", { withTimezone: true }),
    /**
     * Billing / cancellation / withdrawal content. Retention only deletes such
     * a ticket once a `contract_support_links` row carries the facts.
     */
    contractRelevant: boolean("contract_relevant").notNull().default(false),
    /** Tarif (plan id) at submit, from the signed-in household. */
    planHint: text("plan_hint"),
  },
  (t) => [
    uniqueIndex("support_tickets_ref_uidx").on(t.ref),
    uniqueIndex("support_tickets_idempotency_key_uidx").on(t.idempotencyKey),
    index("support_tickets_status_sla_idx")
      .on(t.status, t.slaDueAt)
      .where(sql`${t.firstReplyAt} is null`),
    index("support_tickets_category_status_idx").on(t.category, t.status),
    index("support_tickets_status_closed_idx").on(t.status, t.closedAt),
    index("support_tickets_email_idx").on(sql`lower(${t.email})`),
    index("support_tickets_waiting_activity_idx")
      .on(t.lastActivityAt)
      .where(sql`${t.status} = 'waiting'`),
    index("support_tickets_purge_after_idx")
      .on(t.purgeAfter)
      .where(sql`${t.purgeAfter} is not null`),
  ],
);

export const supportTicketMessages = pgTable(
  "support_ticket_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => supportTickets.id, { onDelete: "cascade" }),
    /** inbound | outbound | note | event (status/severity history) */
    kind: text("kind").notNull(),
    /** Staff author; null = requester (inbound) or system. */
    authorUserId: uuid("author_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    bodyText: text("body_text").notNull(),
    /** Outbound only: set after Resend accepted the mail (null = in flight). */
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("support_ticket_messages_ticket_created_idx").on(
      t.ticketId,
      t.createdAt,
    ),
  ],
);
