/**
 * Database settings for the self-host image, checked before anything runs.
 * Pure: no driver and no sockets, so Vitest can cover it.
 */

import { captainAppPasswordProblem } from "./captain-app-role-password";

export type SelfHostDbSettings = {
  /** Owner role: migrations, FORCE RLS and grants. */
  ownerUrl: string;
  /** Password for captain_app, taken from DATABASE_URL so both always match. */
  appPassword: string;
};

function parseUrl(value: string): URL | null {
  try {
    return new URL(value.replace(/^postgresql:/i, "postgres:"));
  } catch {
    return null;
  }
}

/** Returns the settings, or one sentence that says what to fix. Never a URL. */
export function readSelfHostDbSettings(
  env: Record<string, string | undefined>,
): SelfHostDbSettings | { problem: string } {
  const ownerUrl = env.DATABASE_URL_UNPOOLED?.trim() ?? "";
  if (!ownerUrl) {
    return {
      problem:
        "DATABASE_URL_UNPOOLED is not set. It connects as the owner role, for example westara_owner.",
    };
  }
  const owner = parseUrl(ownerUrl);
  if (!owner) return { problem: "DATABASE_URL_UNPOOLED is not a valid URL." };
  if (owner.username === "captain_app") {
    return {
      problem:
        "DATABASE_URL_UNPOOLED uses captain_app. It must connect as the owner role, for example westara_owner.",
    };
  }

  const appUrl = env.DATABASE_URL?.trim() ?? "";
  if (!appUrl) {
    return { problem: "DATABASE_URL is not set. It connects as captain_app." };
  }
  const app = parseUrl(appUrl);
  if (!app) return { problem: "DATABASE_URL is not a valid URL." };
  if (app.username !== "captain_app") {
    return {
      problem:
        "DATABASE_URL must connect as captain_app, not as the owner role. Otherwise row-level security does not apply.",
    };
  }
  if (app.pathname !== owner.pathname) {
    return {
      problem:
        "DATABASE_URL and DATABASE_URL_UNPOOLED name different databases.",
    };
  }

  const passwordProblem = captainAppPasswordProblem(app.password);
  if (passwordProblem) {
    return {
      problem: `The captain_app password in DATABASE_URL is not usable: ${passwordProblem.replace("CAPTAIN_APP_PASSWORD", "it")}`,
    };
  }
  return { ownerUrl, appPassword: app.password };
}

const NOT_READY_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ETIMEDOUT",
  "EHOSTUNREACH",
  "57P03", // cannot_connect_now: Postgres is still starting
]);

/**
 * True while Postgres may simply not be up yet. A wrong password or a missing
 * database is not: waiting would only hide it.
 */
export function isPostgresNotReadyError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  if ("code" in error && NOT_READY_CODES.has(String(error.code))) return true;
  // Node reports several failed addresses (IPv4 and IPv6) as one AggregateError.
  if (error instanceof AggregateError) {
    return error.errors.some(isPostgresNotReadyError);
  }
  return (
    error instanceof Error &&
    /connection terminated|timeout expired/i.test(error.message)
  );
}
