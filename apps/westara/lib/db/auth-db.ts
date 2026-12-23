import { neon } from "@neondatabase/serverless";
import type { NeonHttpDatabase } from "drizzle-orm/neon-http";
import { drizzle as drizzleNeonHttp } from "drizzle-orm/neon-http";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type pg from "pg";

import { createCaptainDb, getOrCreatePool } from "./connection";
import {
  normalizeDatabaseUrl,
  usesNeonDriver,
} from "./connection-string-shared";
import {
  assertPreviewConnectionStringNotProduction,
  assertPreviewDatabaseNotProduction,
} from "./preview-database-guard-shared";
import * as schema from "./schema";

export type AuthDb =
  | NeonHttpDatabase<typeof schema>
  | NodePgDatabase<typeof schema>;

/** Auth.js adapter only — stateless HTTP on Neon; node-postgres pool on any other host. */
let authDbInstance: AuthDb | undefined;
const authPoolCache: { pool?: pg.Pool } = {};

/**
 * Normalize + validate DATABASE_URL without printing secrets.
 * neon() only says "not a valid URL" — this surfaces role/host shape issues
 * after captain_app rotations.
 */
export function resolveAuthDatabaseUrl(raw: string | undefined | null): string {
  assertPreviewDatabaseNotProduction();
  const url = normalizeDatabaseUrl(raw);
  if (!url) {
    throw new Error("Missing environment variable: DATABASE_URL");
  }
  assertPreviewConnectionStringNotProduction(url);

  let parsed: URL;
  try {
    // URL() requires a WHATWG-compatible scheme for reliable parsing.
    parsed = new URL(url.replace(/^postgresql:/i, "postgres:"));
  } catch {
    throw new Error(
      `DATABASE_URL is not a valid URL (length=${url.length}, startsWithPostgres=${/^(postgres|postgresql):\/\//i.test(url)}). Re-sync captain_app pooler URL via scripts/provision-captain-app-role.mts --sync-vercel production.`,
    );
  }

  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new Error(
      `DATABASE_URL must use postgres:// or postgresql:// (got protocol=${parsed.protocol.replace(":", "")}).`,
    );
  }
  if (
    !parsed.username ||
    !parsed.hostname ||
    !parsed.pathname ||
    parsed.pathname === "/"
  ) {
    throw new Error(
      `DATABASE_URL missing username, host, or database name (user=${parsed.username || "?"}, host=${parsed.hostname || "?"}). Expected captain_app pooler URL.`,
    );
  }

  return url;
}

export function getAuthDb(): AuthDb {
  if (!authDbInstance) {
    const url = resolveAuthDatabaseUrl(process.env.DATABASE_URL);

    if (!usesNeonDriver(url)) {
      const pool = getOrCreatePool(url, authPoolCache) as pg.Pool;
      authDbInstance = createCaptainDb(pool);
    } else {
      try {
        authDbInstance = drizzleNeonHttp(neon(url), { schema });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (/not a valid URL|No database connection string/i.test(message)) {
          throw new Error(
            `Auth DB neon() rejected DATABASE_URL (user=${safeDbUser(url)}, host=${safeDbHost(url)}). ${message.split("Connection string:")[0].trim()} — verify Production DATABASE_URL is the captain_app *pooler* string (hex password).`,
          );
        }
        throw error;
      }
    }
  }
  return authDbInstance;
}

function safeDbUser(connectionString: string): string {
  try {
    return (
      new URL(connectionString.replace(/^postgresql:/i, "postgres:"))
        .username || "?"
    );
  } catch {
    return "?";
  }
}

function safeDbHost(connectionString: string): string {
  try {
    return (
      new URL(connectionString.replace(/^postgresql:/i, "postgres:"))
        .hostname || "?"
    );
  } catch {
    return "?";
  }
}
