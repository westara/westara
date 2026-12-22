import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./auth-schema";
import { userOwnedPolicies } from "./rls";

/**
 * MCP connector storage.
 *
 * Three shapes:
 *  - `mcp_oauth_clients` — pre-registered static clients (grok, grok-bot,
 *    cursor). No dynamic client registration: DCR is deprecated in the MCP
 *    authorization spec (2026-07-28).
 *  - `mcp_oauth_grants` — one consent grant per (user, client). Carries the
 *    granted scopes and the per-token Art. 9 opt-in flag.
 *  - `mcp_oauth_tokens` — issued access / refresh tokens. Only hashes are
 *    stored; the raw token never touches the database.
 *
 * Audit rows live in `audit_log` (existing table) so the connector does not
 * add a second audit store.
 */

/** Pre-registered OAuth client. Public client: PKCE only, no secret. */
export const mcpOauthClients = pgTable(
  "mcp_oauth_clients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Public client id issued to the MCP client. */
    clientId: text("client_id").notNull(),
    clientName: text("client_name").notNull(),
    /**
     * Exact redirect URIs. Empty denies every redirect.
     * Local and QA: Ops → Banks & brokers → AI clients. Production: a
     * migration, or the service-role SQL on `replaceMcpClientRedirectUris`.
     */
    redirectUris: text("redirect_uris").array().notNull(),
    /** Human-facing label for the consent screen. */
    displayName: text("display_name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("mcp_oauth_clients_client_id_uidx").on(t.clientId)],
);

/**
 * Consent grant. One row per (user, client). Revoking deletes the row and
 * every token that belongs to it.
 */
export const mcpOauthGrants = pgTable(
  "mcp_oauth_grants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull(),
    /** Granted scopes, space separated (OAuth scope format). */
    scopes: text("scopes").notNull().default(""),
    /**
     * Per-client Art. 9(2)(a) flag. Live only together with
     * `art9ConsentedAt` and a null `art9WithdrawnAt`. Reads still unmask
     * only the token holder's own accounts. Joint stays masked.
     */
    includeArt9: boolean("include_art9").notNull().default(false),
    /** Set when the captain grants Art. 9 consent for this client. */
    art9ConsentedAt: timestamp("art9_consented_at", { withTimezone: true }),
    /** Consent copy version, for example `2026-10-23-art9-b-v1`. */
    art9ConsentVersion: text("art9_consent_version"),
    /** Set when the captain withdraws Art. 9 consent. The grant can stay. */
    art9WithdrawnAt: timestamp("art9_withdrawn_at", { withTimezone: true }),
    grantedAt: timestamp("granted_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    /** Last successful tool call. Null until the first call. */
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("mcp_oauth_grants_user_client_uidx").on(t.userId, t.clientId),
    index("mcp_oauth_grants_user_idx").on(t.userId),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

/**
 * Issued tokens. Only SHA-256 hashes are stored — the raw token is returned
 * to the client once and never persisted.
 */
export const mcpOauthTokens = pgTable(
  "mcp_oauth_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    grantId: uuid("grant_id")
      .notNull()
      .references(() => mcpOauthGrants.id, { onDelete: "cascade" }),
    /** SHA-256 hex of the raw token. */
    tokenHash: text("token_hash").notNull(),
    /** `access` | `refresh`. */
    kind: text("kind").notNull(),
    /** Scopes bound to this token. */
    scopes: text("scopes").notNull().default(""),
    /** Audience — the canonical MCP resource URI. */
    audience: text("audience").notNull().default(""),
    /** PKCE code challenge this token was issued for (access tokens only). */
    codeChallenge: text("code_challenge"),
    /** `S256`. Plain challenges are rejected. */
    codeChallengeMethod: text("code_challenge_method"),
    /** Opaque per-grant marker, used to invalidate a whole token family. */
    familyId: uuid("family_id"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    /** Set when this token was replaced by a rotation. */
    rotatedAt: timestamp("rotated_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("mcp_oauth_tokens_token_hash_uidx").on(t.tokenHash),
    index("mcp_oauth_tokens_grant_idx").on(t.grantId),
    index("mcp_oauth_tokens_expires_idx").on(t.expiresAt),
    index("mcp_oauth_tokens_family_idx").on(t.familyId),
  ],
).enableRLS();

/**
 * Per-call audit trail. Who called which tool, when, with which scopes and
 * how many rows came back. No payload content, no IP.
 */
export const mcpAuditLog = pgTable(
  "mcp_audit_log",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedAlwaysAsIdentity(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull(),
    /** Tool name, or `mcp.meta` for non-tool calls. */
    tool: text("tool").notNull(),
    /** Space separated scopes the call was allowed under. */
    scopes: text("scopes").notNull().default(""),
    /** `ok` | `error`. */
    result: text("result").notNull().default("ok"),
    /** Rows returned. 0 for errors. */
    rowCount: integer("row_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("mcp_audit_log_user_created_idx").on(t.userId, t.createdAt),
    index("mcp_audit_log_created_idx").on(t.createdAt),
    check("mcp_audit_log_result_check", sql`${t.result} in ('ok', 'error')`),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();
