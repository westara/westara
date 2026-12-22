/**
 * Direct (non-pooler) Postgres URL selection.
 * Pure — no driver, no sockets. Safe for Drizzle config and Vitest.
 */

import { normalizeDatabaseUrl } from "./connection-string-shared";

export type EnvLike = Record<string, string | undefined>;

export type MigrationDatabaseUrlSource =
  | "DIRECT_URL"
  | "DATABASE_URL_UNPOOLED"
  | "DATABASE_URL";

export type MigrationDatabaseUrlChoice = {
  url: string;
  source: MigrationDatabaseUrlSource;
};

function read(env: EnvLike, name: string): string {
  return normalizeDatabaseUrl(env[name]);
}

/**
 * Owner / migrate host. `DIRECT_URL` when set, otherwise `DATABASE_URL_UNPOOLED`.
 * Never `DATABASE_URL` — after the pooler flip that name is `captain_app` on PgBouncer.
 */
export function resolveDirectDatabaseUrl(env: EnvLike): string {
  return read(env, "DIRECT_URL") || read(env, "DATABASE_URL_UNPOOLED");
}

/**
 * Privileged runtime (owner, service, cron, household bootstrap).
 * `DATABASE_SERVICE_URL`, else the direct URL. No pooler fallback.
 */
export function resolveOwnerDatabaseUrl(env: EnvLike): string {
  return read(env, "DATABASE_SERVICE_URL") || resolveDirectDatabaseUrl(env);
}

/**
 * Drizzle migrate URL.
 * Direct host first. `DATABASE_URL` only when both direct names are missing
 * and this is not Vercel (local Postgres and CI). On Vercel a missing direct
 * URL stays empty so the build fails closed instead of migrating through the pooler.
 */
export function resolveMigrationDatabaseUrl(
  env: EnvLike,
): MigrationDatabaseUrlChoice | null {
  const direct = read(env, "DIRECT_URL");
  if (direct) return { url: direct, source: "DIRECT_URL" };
  const unpooled = read(env, "DATABASE_URL_UNPOOLED");
  if (unpooled) return { url: unpooled, source: "DATABASE_URL_UNPOOLED" };
  if (env.VERCEL) return null;
  const runtime = read(env, "DATABASE_URL");
  if (runtime) return { url: runtime, source: "DATABASE_URL" };
  return null;
}
