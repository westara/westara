import { sql } from "drizzle-orm";
import type pg from "pg";
import { requireEnv } from "@/lib/env";
import { logger } from "@/lib/logger";

import {
  type CaptainDb,
  createCaptainDb,
  createCaptainDbForClient,
  getOrCreatePool,
  invalidatePoolForConnectionString,
} from "./connection";
import { withDbConnectionRetry } from "./connection-retry";
import { normalizeDatabaseUrl } from "./connection-string-shared";
import { resolveOwnerDatabaseUrl } from "./direct-database-url-shared";
import {
  formatDbErrorForLog,
  preserveTransactionError,
} from "./postgres-error-shared";

const userPoolCache: { pool?: ReturnType<typeof getOrCreatePool> } = {};
const ownerPoolCache: { pool?: ReturnType<typeof getOrCreatePool> } = {};

function requireNormalizedDatabaseUrl(name: "DATABASE_URL"): string {
  const raw = process.env[name];
  const url = normalizeDatabaseUrl(raw ?? requireEnv(name));
  if (!url) {
    throw new Error(`Missing environment variable: ${name}`);
  }
  return url;
}

function ownerConnectionString(): string {
  const url = resolveOwnerDatabaseUrl(process.env);
  if (!url) {
    throw new Error("Missing environment variable: DATABASE_URL_UNPOOLED");
  }
  return url;
}

function getUserPool() {
  return getOrCreatePool(
    requireNormalizedDatabaseUrl("DATABASE_URL"),
    userPoolCache,
  );
}

/** Owner / migration role — bypasses RLS for global tables (price_cache, price_history). */
function getOwnerPool() {
  return getOrCreatePool(ownerConnectionString(), ownerPoolCache);
}

/** Drop the singleton captain_app / user pool (e.g. after Neon WebSocket death). */
export function invalidateUserPool(): void {
  const url = normalizeDatabaseUrl(process.env.DATABASE_URL);
  if (!url) {
    userPoolCache.pool = undefined;
    return;
  }
  invalidatePoolForConnectionString(url);
  userPoolCache.pool = undefined;
}

/** Drop the singleton owner/service pool (e.g. after Neon WebSocket death). */
export function invalidateOwnerPool(): void {
  const url = resolveOwnerDatabaseUrl(process.env);
  if (!url) {
    ownerPoolCache.pool = undefined;
    return;
  }
  invalidatePoolForConnectionString(url);
  ownerPoolCache.pool = undefined;
}

function createDb(): CaptainDb {
  return createCaptainDb(getUserPool());
}

function createOwnerDb(): CaptainDb {
  return createCaptainDb(getOwnerPool());
}

export type { CaptainDb };

/** Local to the open TX — abort stuck FIFO / AIS work before the pooler holds a client. */
const TENANT_STATEMENT_TIMEOUT = "15s";
const TENANT_IDLE_IN_TX_TIMEOUT = "10s";

export async function applyTenantTransactionGuards(
  tx: CaptainDb,
  userId?: string,
): Promise<void> {
  if (userId === undefined) {
    await tx.execute(
      sql`select set_config('statement_timeout', ${TENANT_STATEMENT_TIMEOUT}, true), set_config('idle_in_transaction_session_timeout', ${TENANT_IDLE_IN_TX_TIMEOUT}, true)`,
    );
    return;
  }
  await tx.execute(
    sql`select set_config('statement_timeout', ${TENANT_STATEMENT_TIMEOUT}, true), set_config('idle_in_transaction_session_timeout', ${TENANT_IDLE_IN_TX_TIMEOUT}, true), set_config('app.current_user_id', ${userId}, true)`,
  );
}

/**
 * User-scoped queries — sets `app.current_user_id` inside a transaction so RLS
 * sees the same session on one connection (neon-http cannot do this).
 * Retries once on transient Neon/pg connection death (new pool + transaction).
 */
export async function withUserDb<T>(
  userId: string,
  fn: (db: CaptainDb) => Promise<T>,
): Promise<T> {
  return withDbConnectionRetry(
    async () => {
      const db = createDb();
      return db.transaction(async (tx) => {
        await applyTenantTransactionGuards(tx, userId);
        return fn(tx);
      });
    },
    { label: "withUserDb", onRetry: invalidateUserPool },
  );
}

/**
 * Privileged service connection — webhooks, auth bootstrap, cross-tenant reads.
 * Uses the owner pool (not runtime `DATABASE_URL`) so FORCE RLS still works when
 * tenant traffic uses `captain_app` via `withUserDb`.
 */
export async function withServiceDb<T>(
  fn: (db: CaptainDb) => Promise<T>,
): Promise<T> {
  return withDbConnectionRetry(async () => fn(createOwnerDb()), {
    label: "withServiceDb",
    onRetry: invalidateOwnerPool,
  });
}

/**
 * Checked-out client, explicit COMMIT/ROLLBACK.
 * Drizzle's `db.transaction` runs `rollback` in the same `catch` and throws
 * that failure instead of the error from the body.
 */
type CheckedOutClient = {
  query: (text: string) => Promise<unknown>;
  release: (err?: Error | boolean) => void;
};

async function runOwnerClientTransaction<T>(
  fn: (db: CaptainDb) => Promise<T>,
  userId?: string,
): Promise<T> {
  const connectionString = ownerConnectionString();
  const pool = getOrCreatePool(connectionString, ownerPoolCache);
  const client = (await pool.connect()) as CheckedOutClient;
  const db = createCaptainDbForClient(
    connectionString,
    client as pg.PoolClient,
  );
  let released = false;
  const release = (err?: Error) => {
    if (released) return;
    released = true;
    client.release(err);
  };

  try {
    await client.query("BEGIN");
    await applyTenantTransactionGuards(db, userId);
    const result = await fn(db);
    await client.query("COMMIT");
    release();
    return result;
  } catch (original) {
    let rollbackError: unknown;
    try {
      await client.query("ROLLBACK");
    } catch (err) {
      rollbackError = err;
      logger.warn("db.transaction.rollback_failed", formatDbErrorForLog(err));
    }
    release(rollbackError instanceof Error ? rollbackError : undefined);
    throw preserveTransactionError(original, rollbackError);
  }
}

/**
 * Owner/service pool inside one transaction — household All / other-person
 * persist+derive. Does **not** set `app.current_user_id` (never session-as
 * another member). Callers must still `ledgerUserIdPredicate` / writeUserId.
 */
export async function withServiceDbTransaction<T>(
  fn: (db: CaptainDb) => Promise<T>,
): Promise<T> {
  return withDbConnectionRetry(() => runOwnerClientTransaction(fn), {
    label: "withServiceDbTransaction",
    onRetry: invalidateOwnerPool,
  });
}

/**
 * Owner connection — writes to RLS-protected global tables (price_cache, price_history).
 * Uses DATABASE_SERVICE_URL when set, otherwise DIRECT_URL, otherwise
 * DATABASE_URL_UNPOOLED (neondb_owner). Never the runtime pooler URL.
 */
export async function withOwnerDb<T>(
  fn: (db: CaptainDb) => Promise<T>,
): Promise<T> {
  return withDbConnectionRetry(async () => fn(createOwnerDb()), {
    label: "withOwnerDb",
    onRetry: invalidateOwnerPool,
  });
}

/**
 * Privileged tenant session — owner/unpooled connection plus `app.current_user_id`.
 * Use for system jobs that write tenant rows under FORCE RLS (cron snapshots,
 * household bootstrap) without relying on `captain_app` pooler session stickiness.
 */
async function withPrivilegedTenantDb<T>(
  userId: string,
  fn: (db: CaptainDb) => Promise<T>,
): Promise<T> {
  return withDbConnectionRetry(
    async () => {
      const db = createOwnerDb();
      return db.transaction(async (tx) => {
        await applyTenantTransactionGuards(tx, userId);
        return fn(tx);
      });
    },
    { label: "withPrivilegedTenantDb", onRetry: invalidateOwnerPool },
  );
}

/** Household bootstrap — first membership rows on new households. */
export async function withHouseholdBootstrapDb<T>(
  userId: string,
  fn: (db: CaptainDb) => Promise<T>,
): Promise<T> {
  return withPrivilegedTenantDb(userId, fn);
}

/** Cron tenant writes — price refresh snapshots, per-user fleet maintenance. */
export async function withCronTenantDb<T>(
  userId: string,
  fn: (db: CaptainDb) => Promise<T>,
): Promise<T> {
  return withPrivilegedTenantDb(userId, fn);
}
