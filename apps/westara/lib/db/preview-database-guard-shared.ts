/**
 * Vercel Preview must not open the production Neon endpoint.
 *
 * The prod hostname comes from PROD_DATABASE_HOST (not a secret). A hostname
 * committed in git would go stale when a restore mints a new endpoint
 * (issue #225). Pooler and direct forms compare equal: the first DNS label
 * may end in `-pooler`.
 *
 * Fail closed on VERCEL_ENV=preview when that hostname is unset or when any
 * runtime/migrate URL is the same endpoint. Production and development skip
 * this check. Errors name the env var and the hostname only.
 */

import { normalizeDatabaseUrl } from "./connection-string-shared";

const PREVIEW = "preview";

/** Env vars that can open Neon. DATABASE_URL is required on Preview. */
const OPTIONAL_URLS = [
  "DATABASE_URL_UNPOOLED",
  "DIRECT_URL",
  "DATABASE_SERVICE_URL",
] as const;

export type PreviewDatabaseGuardResult =
  | { ok: true }
  | { ok: false; message: string };

function refuse(detail: string): PreviewDatabaseGuardResult {
  return { ok: false, message: `Refusing to boot Vercel Preview: ${detail}` };
}

/**
 * Hostname only. Accepts a postgres URL or a bare host (optionally :port).
 * Returns null when the value is empty or unparseable. Never returns userinfo.
 */
export function databaseHostname(
  raw: string | undefined | null,
): string | null {
  const normalized = normalizeDatabaseUrl(raw);
  if (!normalized) return null;

  const candidate = normalized.replace(/^postgresql:/i, "postgres:");
  if (/^[a-z][a-z0-9+.-]*:/i.test(candidate)) {
    try {
      const parsed = new URL(candidate);
      if (
        parsed.protocol !== "postgres:" &&
        parsed.protocol !== "postgresql:"
      ) {
        return null;
      }
      return parsed.hostname || null;
    } catch {
      return null;
    }
  }

  const bare = candidate.split("/")[0]?.split("@").pop()?.trim() ?? "";
  const host = bare.startsWith("[")
    ? bare.slice(1).split("]")[0]?.trim()
    : bare.split(":")[0]?.trim();
  if (!host || !/^[a-z0-9.-]+$/i.test(host)) return null;
  return host;
}

/** Same Neon endpoint for `ep-name` and `ep-name-pooler`. */
export function neonEndpointHostname(hostname: string): string {
  const lower = hostname.trim().toLowerCase().replace(/\.$/, "");
  const dot = lower.indexOf(".");
  const label = dot === -1 ? lower : lower.slice(0, dot);
  const rest = dot === -1 ? "" : lower.slice(dot);
  return `${label.replace(/-pooler$/, "")}${rest}`;
}

function configuredProdEndpoints(raw: string | undefined): string[] {
  if (!raw?.trim()) return [];
  const keys: string[] = [];
  for (const part of raw.split(/[\s,]+/)) {
    const host = databaseHostname(part);
    if (!host) continue;
    const key = neonEndpointHostname(host);
    if (key && !keys.includes(key)) keys.push(key);
  }
  return keys;
}

function hostMatchesProd(
  host: string,
  prodEndpoints: readonly string[],
): boolean {
  return prodEndpoints.includes(neonEndpointHostname(host));
}

/**
 * Preview-only. Off preview this returns ok even when DATABASE_URL is missing.
 */
export function evaluatePreviewDatabaseGuard(
  env: NodeJS.ProcessEnv = process.env,
): PreviewDatabaseGuardResult {
  if (env.VERCEL_ENV !== PREVIEW) return { ok: true };

  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl?.trim()) {
    return refuse("missing DATABASE_URL.");
  }

  const runtimeHost = databaseHostname(databaseUrl);
  if (!runtimeHost) {
    return refuse("DATABASE_URL host is unparseable.");
  }

  const prodRaw = env.PROD_DATABASE_HOST;
  if (!prodRaw?.trim()) {
    return refuse(
      "PROD_DATABASE_HOST is unset. Set it to the production Neon endpoint hostname (no user, password, or URL).",
    );
  }

  const prodEndpoints = configuredProdEndpoints(prodRaw);
  if (prodEndpoints.length === 0) {
    return refuse(
      "PROD_DATABASE_HOST is not a hostname. Set the production Neon endpoint hostname only.",
    );
  }

  if (hostMatchesProd(runtimeHost, prodEndpoints)) {
    return refuse(
      `DATABASE_URL host matches the production Neon endpoint (${neonEndpointHostname(runtimeHost)}). Point Preview DATABASE_URL and DATABASE_URL_UNPOOLED at a non-production branch.`,
    );
  }

  for (const name of OPTIONAL_URLS) {
    const raw = env[name];
    if (!raw?.trim()) continue;
    const host = databaseHostname(raw);
    if (!host) {
      return refuse(`${name} host is unparseable.`);
    }
    if (hostMatchesProd(host, prodEndpoints)) {
      return refuse(
        `${name} host matches the production Neon endpoint (${neonEndpointHostname(host)}). Point Preview database URLs at a non-production branch.`,
      );
    }
  }

  return { ok: true };
}

export function assertPreviewDatabaseNotProduction(
  env: NodeJS.ProcessEnv = process.env,
): void {
  const result = evaluatePreviewDatabaseGuard(env);
  if (!result.ok) {
    throw new Error(result.message);
  }
}

/**
 * Check one connection string about to be opened. No-op off Preview.
 * Still fail closed when PROD_DATABASE_HOST is missing.
 */
export function assertPreviewConnectionStringNotProduction(
  connectionString: string,
  env: NodeJS.ProcessEnv = process.env,
): void {
  if (env.VERCEL_ENV !== PREVIEW) return;

  assertPreviewDatabaseNotProduction(env);

  const host = databaseHostname(connectionString);
  if (!host) {
    throw new Error(
      "Refusing to boot Vercel Preview: database connection host is unparseable.",
    );
  }

  const prodEndpoints = configuredProdEndpoints(env.PROD_DATABASE_HOST);
  if (hostMatchesProd(host, prodEndpoints)) {
    throw new Error(
      `Refusing to boot Vercel Preview: database connection host matches the production Neon endpoint (${neonEndpointHostname(host)}).`,
    );
  }
}
