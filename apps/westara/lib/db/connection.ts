import { Pool as NeonPool } from "@neondatabase/serverless";
import type { NeonDatabase } from "drizzle-orm/neon-serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import pg from "pg";

import { logger } from "@/lib/logger";

import { usesNeonDriver } from "./connection-string-shared";
import { wrapPgPoolConnect } from "./pg-client-serialize";
import {
  CAPTAIN_POOL_OPTIONS,
  connectionHostLabel,
  isIdleConnectionTerminationError,
  poolClientErrorFields,
} from "./pool-config-shared";
import {
  assertPreviewConnectionStringNotProduction,
  assertPreviewDatabaseNotProduction,
} from "./preview-database-guard-shared";
import * as schema from "./schema";

export type CaptainDb =
  | NeonDatabase<typeof schema>
  | NodePgDatabase<typeof schema>;

type DbPool = NeonPool | pg.Pool;

const poolRegistry = new Map<string, DbPool>();

export function isLocalPostgres(connectionString: string): boolean {
  try {
    const normalized = connectionString.replace(/^postgresql:/i, "postgres:");
    const host = new URL(normalized).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

/**
 * Idle client errors must be handled or Node treats them as uncaught and the
 * Vercel isolate exits (status 129) — taking in-flight /login, /bridge, crons with it.
 */
export function attachPoolErrorHandler(
  pool: DbPool,
  connectionString: string,
): void {
  const host = connectionHostLabel(connectionString);
  // Neon Pool extends EventEmitter / pg.Pool — both support `error`.
  pool.on("error", (err: Error) => {
    const fields = poolClientErrorFields(err);
    if (isIdleConnectionTerminationError(err)) {
      logger.warn("db.pool.idle_client_terminated", {
        host,
        ...fields,
      });
      return;
    }
    logger.error("db.pool.client_error", {
      host,
      ...fields,
    });
  });
}

function createPool(connectionString: string): DbPool {
  const options = {
    connectionString,
    max: CAPTAIN_POOL_OPTIONS.max,
    min: CAPTAIN_POOL_OPTIONS.min,
    idleTimeoutMillis: CAPTAIN_POOL_OPTIONS.idleTimeoutMillis,
    connectionTimeoutMillis: CAPTAIN_POOL_OPTIONS.connectionTimeoutMillis,
    maxUses: CAPTAIN_POOL_OPTIONS.maxUses,
    maxLifetimeSeconds: CAPTAIN_POOL_OPTIONS.maxLifetimeSeconds,
    allowExitOnIdle: CAPTAIN_POOL_OPTIONS.allowExitOnIdle,
  };

  if (!usesNeonDriver(connectionString)) {
    // maxLifetimeSeconds is supported by pg pools used in practice; types lag behind.
    const pool = wrapPgPoolConnect(
      new pg.Pool(options as pg.PoolConfig & { maxLifetimeSeconds: number }),
    );
    attachPoolErrorHandler(pool, connectionString);
    return pool;
  }

  const pool = new NeonPool(options);
  // Neon Pool extends pg.Pool — same pg@9 client.query() deprecation applies.
  wrapPgPoolConnect(pool as unknown as pg.Pool);
  attachPoolErrorHandler(pool, connectionString);
  return pool;
}

function isPgPool(pool: DbPool): pool is pg.Pool {
  return pool instanceof pg.Pool;
}

export function createCaptainDb(pool: DbPool): CaptainDb {
  if (isPgPool(pool)) {
    return drizzlePg(pool, { schema });
  }
  return drizzleNeon(pool, { schema });
}

/**
 * Drizzle bound to one checked-out client. Callers own BEGIN/COMMIT/ROLLBACK
 * so a failed rollback cannot replace the error that aborted the transaction.
 */
export function createCaptainDbForClient(
  connectionString: string,
  client: pg.PoolClient,
): CaptainDb {
  if (!usesNeonDriver(connectionString)) {
    return drizzlePg(client, { schema });
  }
  return drizzleNeon(client as unknown as NeonPool, { schema });
}

/** One pool per connection string — shared by tenant, auth, and owner helpers. */
export function getOrCreatePool(
  connectionString: string,
  cache?: { pool?: DbPool },
): DbPool {
  assertPreviewDatabaseNotProduction();
  assertPreviewConnectionStringNotProduction(connectionString);

  const cached = poolRegistry.get(connectionString);
  if (cached) {
    if (cache) cache.pool = cached;
    return cached;
  }

  const pool = createPool(connectionString);
  poolRegistry.set(connectionString, pool);
  if (cache) cache.pool = pool;
  return pool;
}

/**
 * Drop a cached pool so the next getOrCreatePool builds a fresh Neon/pg Pool.
 * Used after connection death so proxy/auth retries do not reuse a dead WebSocket pool.
 */
export function invalidatePoolForConnectionString(
  connectionString: string,
): void {
  const existing = poolRegistry.get(connectionString);
  if (!existing) return;
  poolRegistry.delete(connectionString);
  const end = (existing as { end?: () => Promise<void> }).end;
  if (typeof end === "function") {
    void end.call(existing).catch(() => {
      /* pool may already be dead */
    });
  }
  logger.warn("db.pool.invalidated", {
    host: connectionHostLabel(connectionString),
  });
}

/** Test-only: drop cached pools (does not end open sockets). */
export function resetPoolRegistryForTests(): void {
  poolRegistry.clear();
}
