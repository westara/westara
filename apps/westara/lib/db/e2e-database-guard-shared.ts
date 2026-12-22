import { assertPreviewDatabaseNotProduction } from "./preview-database-guard-shared";

/**
 * Keep Playwright / start:e2e off production Neon.
 *
 * Prefer:
 *   E2E_DATABASE_URL=...              # dedicated branch/DB
 *   E2E_DATABASE_URL_UNPOOLED=...     # optional direct host
 *
 * Escape hatch (shared DB — not recommended):
 *   E2E_ALLOW_SHARED_DB=true
 */

export function isLocalPostgresHost(connectionString: string): boolean {
  try {
    const normalized = connectionString.replace(/^postgresql:/i, "postgres:");
    const host = new URL(normalized).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

/** Copy E2E_* URLs onto DATABASE_URL* so the app and helpers use the isolated DB. */
export function applyE2eDatabaseEnv(
  env: NodeJS.ProcessEnv = process.env,
): void {
  const e2eUrl = env.E2E_DATABASE_URL?.trim();
  const e2eUnpooled = env.E2E_DATABASE_URL_UNPOOLED?.trim();
  if (e2eUrl) {
    env.DATABASE_URL = e2eUrl;
    env.DATABASE_URL_UNPOOLED = e2eUnpooled || e2eUrl;
  }
}

export type E2eDatabaseGuardResult =
  | { ok: true; mode: "local" | "explicit_e2e_url" | "shared_allowed" }
  | { ok: false; message: string };

/**
 * Refuse non-local DATABASE_URL unless the operator opts into shared DB use.
 */
export function evaluateE2eDatabaseGuard(
  env: NodeJS.ProcessEnv = process.env,
): E2eDatabaseGuardResult {
  applyE2eDatabaseEnv(env);

  const url = env.DATABASE_URL?.trim() ?? "";
  if (!url) {
    return {
      ok: false,
      message:
        "E2E requires DATABASE_URL (or E2E_DATABASE_URL). Point it at a local Postgres or a dedicated Neon e2e branch — not production.",
    };
  }

  if (isLocalPostgresHost(url)) {
    return { ok: true, mode: "local" };
  }

  if (env.E2E_DATABASE_URL?.trim()) {
    return { ok: true, mode: "explicit_e2e_url" };
  }

  if (env.E2E_ALLOW_SHARED_DB === "true") {
    return { ok: true, mode: "shared_allowed" };
  }

  let host = "(unparseable)";
  try {
    host = new URL(url.replace(/^postgresql:/i, "postgres:")).hostname;
  } catch {
    /* keep placeholder */
  }

  return {
    ok: false,
    message: [
      "Refusing to run E2E against a non-local database (would pollute live tenants / price_cache).",
      `DATABASE_URL host: ${host}`,
      "",
      "Fix (pick one):",
      "  1) Use a dedicated Neon branch and set:",
      "       E2E_DATABASE_URL=postgresql://…@…/neondb",
      "       E2E_DATABASE_URL_UNPOOLED=postgresql://…@…/neondb  # optional",
      "  2) Run against local Postgres (CI uses localhost:5432).",
      "  3) Override only if you accept shared-DB pollution:",
      "       E2E_ALLOW_SHARED_DB=true",
      "",
      "If you already polluted a shared DB:",
      "  pnpm db:clear-fixture-tenants -- --execute",
      "  pnpm db:clear-e2e-price-cache -- --execute",
    ].join("\n"),
  };
}

export function assertE2eDatabaseSafe(
  env: NodeJS.ProcessEnv = process.env,
): void {
  applyE2eDatabaseEnv(env);
  assertPreviewDatabaseNotProduction(env);
  const result = evaluateE2eDatabaseGuard(env);
  if (!result.ok) {
    console.error(result.message);
    throw new Error(
      "E2E database guard blocked a non-local DATABASE_URL. See message above.",
    );
  }
}
