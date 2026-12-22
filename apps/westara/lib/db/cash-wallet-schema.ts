import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  pgTable,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import { profiles } from "./auth-schema";
import { accounts } from "./domain-schema";
import { userOwnedPolicies } from "./rls";

/**
 * Bargeld wallet link: ATM bookings on one bank account deposit into one
 * wallet, and only from `applyFrom` on (forward-only). One link per bank
 * account. Ids and a date only: no amounts, no text.
 */
export const cashWalletLinks = pgTable(
  "cash_wallet_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    bankAccountId: uuid("bank_account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    walletAccountId: uuid("wallet_account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    applyFrom: date("apply_from").notNull(),
    /** Server truth for undo: true only when this link created the wallet. */
    walletCreated: boolean("wallet_created").notNull().default(false),
    /** Server truth for undo: rules this link created. Hand-made rules never land here. */
    createdRuleIds: uuid("created_rule_ids")
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("cash_wallet_links_user_bank").on(t.userId, t.bankAccountId),
    index("cash_wallet_links_wallet_idx").on(t.walletAccountId),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();
