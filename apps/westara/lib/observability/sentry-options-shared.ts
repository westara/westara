/**
 * Pure Sentry env helpers — no SDK import (safe for Vitest + shared config).
 * DSN unset ⇒ observability is a no-op (local/CI without Sentry).
 */

import { WESTARA_PRODUCT_VERSION } from "@captain/brand-shared/product-version-shared";

const SHA_RE = /^[0-9a-f]+$/i;

export function resolveSentryDsn(): string | undefined {
  const server = process.env.SENTRY_DSN?.trim();
  if (server) return server;
  const pub = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim();
  return pub || undefined;
}

export function isSentryEnabled(): boolean {
  return Boolean(resolveSentryDsn());
}

/** Public product version. Source maps upload under the same name. */
export function resolveSentryRelease(): string {
  return WESTARA_PRODUCT_VERSION;
}

/**
 * Deploy id for Sentry `dist`. Full Vercel sha, else the inlined build sha.
 * Missing or non-hex values stay unset.
 */
export function resolveSentryDist(): string | undefined {
  const full = process.env.VERCEL_GIT_COMMIT_SHA?.trim();
  if (full && SHA_RE.test(full)) return full.toLowerCase();
  const pub = process.env.NEXT_PUBLIC_WESTARA_GIT_COMMIT?.trim();
  if (pub && SHA_RE.test(pub)) return pub.toLowerCase();
  return undefined;
}

const DEPLOY_ENVIRONMENTS = new Set(["production", "preview", "development"]);

const LOCAL_HOSTNAME_RE =
  /^(?:localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0|\[?::1\]?|.+\.localhost|.+\.local)$/i;

/** True for loopback / `.local` hosts. Events from these are never production. */
export function isLocalHostname(hostname: string | null | undefined): boolean {
  const host = hostname?.trim();
  return Boolean(host && LOCAL_HOSTNAME_RE.test(host));
}

function normalizeDeployEnvironment(
  raw: string | undefined,
): string | undefined {
  const value = raw?.trim().toLowerCase();
  return value && DEPLOY_ENVIRONMENTS.has(value) ? value : undefined;
}

function isCiOrE2eRun(): boolean {
  const ci = process.env.CI?.trim().toLowerCase();
  return (
    process.env.E2E_SKIP_RATE_LIMITS === "true" ||
    (Boolean(ci) && ci !== "0" && ci !== "false")
  );
}

/**
 * Event environment: production / preview / development (or an explicit name).
 *
 * Order: explicit SENTRY_ENVIRONMENT (or its NEXT_PUBLIC twin, which is the
 * only form a browser bundle can read), a localhost browser, the Vercel deploy
 * environment (VERCEL_ENV on the server, the build-time copy
 * NEXT_PUBLIC_WESTARA_DEPLOY_ENV in the browser), NODE_ENV=development, and a
 * CI or E2E run. Only then NODE_ENV, so a plain `next start` on a laptop is
 * the one case left that needs the request-host guard below.
 */
export function resolveSentryEnvironment(): string {
  const explicit =
    process.env.SENTRY_ENVIRONMENT?.trim() ||
    process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT?.trim();
  if (explicit) return explicit;
  if (
    typeof window !== "undefined" &&
    isLocalHostname(window.location?.hostname)
  ) {
    return "development";
  }
  const deploy =
    normalizeDeployEnvironment(process.env.VERCEL_ENV) ??
    normalizeDeployEnvironment(process.env.NEXT_PUBLIC_WESTARA_DEPLOY_ENV);
  if (deploy) return deploy;
  if (process.env.NODE_ENV === "development") return "development";
  if (isCiOrE2eRun()) return "development";
  return process.env.NODE_ENV || "development";
}

/**
 * Last line of defence for `beforeSend`: an event whose request URL is a local
 * host is a development event, whatever the build said (a `next start` on
 * localhost:3003 is a production build with a localhost URL). An event with no
 * request URL falls back to the browser hostname, then to the server name
 * (a laptop reports `*.local`; a Vercel function does not).
 */
export function withLocalRequestEnvironment<T extends Record<string, unknown>>(
  event: T,
): T {
  const url = (event.request as { url?: unknown } | undefined)?.url;
  let hostname: string | undefined;
  if (typeof url === "string") {
    try {
      hostname = new URL(url).hostname;
    } catch {
      return event;
    }
  } else if (typeof window !== "undefined") {
    hostname = window.location?.hostname;
  } else if (typeof event.server_name === "string") {
    hostname = event.server_name;
  }
  if (!isLocalHostname(hostname) || event.environment === "development") {
    return event;
  }
  return { ...event, environment: "development" };
}

/** Commit sha as a searchable tag (`git_sha:`); `dist` stays the Sentry field. */
export function resolveSentryGitShaTag(): Record<string, string> {
  const sha = resolveSentryDist();
  return sha ? { git_sha: sha } : {};
}

/**
 * v1 default: no tracing in dev; light sample in prod (errors are always full).
 * Override with SENTRY_TRACES_SAMPLE_RATE (0–1).
 */
export function resolveSentryTracesSampleRate(): number {
  const raw = process.env.SENTRY_TRACES_SAMPLE_RATE?.trim();
  if (raw) {
    const n = Number(raw);
    if (Number.isFinite(n) && n >= 0 && n <= 1) return n;
  }
  if (process.env.NODE_ENV === "development") return 0;
  return 0.05;
}

export type SentryReportContext = {
  requestId?: string;
  route?: string;
  userId?: string | null;
  tags?: Record<string, string>;
  extras?: Record<string, unknown>;
};
