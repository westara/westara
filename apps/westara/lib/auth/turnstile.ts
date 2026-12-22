import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

import {
  markTurnstilePassConsumed,
  peekAuthTurnstilePass,
  peekTurnstilePassConsumed,
} from "@/lib/auth/auth-request-context";
import {
  isTurnstileAction,
  type TurnstileAction,
} from "@/lib/auth/turnstile-shared";
import { authSecret, secureAuthCookiesEnabled } from "@/lib/env";
import { logger } from "@/lib/logger";
import {
  getPlatformRuntimeSettingsMeta,
  peekPlatformRuntimeSettings,
} from "@/lib/ops/platform-runtime-settings";
import { resolveTurnstileEnforced } from "@/lib/ops/platform-runtime-settings-shared";

const SITEVERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const MAX_TOKEN_LENGTH = 2048;
export const TURNSTILE_PASS_COOKIE = "captain-turnstile-pass";
const PASS_COOKIE = TURNSTILE_PASS_COOKIE;
const PASS_TTL_MS = 2 * 60_000;

export class TurnstileError extends Error {
  constructor(message = "TURNSTILE_FAILED") {
    super(message);
    this.name = "TurnstileError";
  }
}

type SiteverifyResult = {
  success?: boolean;
  action?: string;
  hostname?: string;
  "error-codes"?: string[];
};

function isE2eSkip(): boolean {
  return process.env.E2E_SKIP_RATE_LIMITS === "true";
}

/** Both secret and public site key must be set for enforcement. */
export function isTurnstileConfigured(): boolean {
  return Boolean(
    process.env.TURNSTILE_SECRET?.trim() &&
      process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim(),
  );
}

/**
 * Whether auth handlers must pass siteverify.
 * Skipped for E2E; skipped when keys are missing; skipped when Ops/env kill.
 * Cold/unloaded Ops settings stay on when configured (fail closed).
 * Async auth paths should call {@link ensureTurnstileEnforced} so a kill
 * is visible immediately after cache miss.
 */
export function isTurnstileEnforced(): boolean {
  if (isE2eSkip()) return false;
  return resolveTurnstileEnforced({
    configured: isTurnstileConfigured(),
    envRaw: process.env.TURNSTILE_ENABLED,
    dbValue: peekPlatformRuntimeSettings()?.flags.turnstileEnforced ?? null,
  });
}

/** Warm Ops policy, then resolve enforcement (use on request/auth paths). */
export async function ensureTurnstileEnforced(): Promise<boolean> {
  if (isE2eSkip()) return false;
  if (!isTurnstileConfigured()) return false;
  await getPlatformRuntimeSettingsMeta({ maxAgeMs: 2_000 });
  return isTurnstileEnforced();
}

function expectedHostnames(): Set<string> {
  const fromEnv = (process.env.TURNSTILE_HOSTNAMES ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);

  if (fromEnv.length > 0) return new Set(fromEnv);

  // Sensible defaults when env is unset but keys are present.
  if (process.env.NODE_ENV === "development") {
    return new Set(["localhost", "127.0.0.1"]);
  }

  const hosts = new Set<string>();
  for (const raw of [
    process.env.NEXTAUTH_URL,
    process.env.AUTH_URL,
    process.env.NEXT_PUBLIC_CAPTAIN_APP_URL,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "",
  ]) {
    if (!raw?.trim()) continue;
    try {
      const host = new URL(
        raw.includes("://") ? raw : `https://${raw}`,
      ).hostname.toLowerCase();
      if (host) hosts.add(host);
    } catch {
      // ignore malformed
    }
  }
  // Always accept production product host when present in defaults.
  hosts.add("app.westara.io");
  return hosts;
}

function isValidTokenShape(token: unknown): token is string {
  return (
    typeof token === "string" &&
    token.length > 0 &&
    token.length <= MAX_TOKEN_LENGTH
  );
}

/**
 * Canonical Cloudflare siteverify. Fail closed on network / shape errors.
 */
export async function verifyTurnstileToken(options: {
  token: unknown;
  action: TurnstileAction;
  remoteip?: string | null;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!(await ensureTurnstileEnforced())) {
    return { ok: true };
  }

  const secret = process.env.TURNSTILE_SECRET?.trim();
  if (!secret) {
    return { ok: false, reason: "not_configured" };
  }

  if (!isValidTokenShape(options.token)) {
    return { ok: false, reason: "invalid_token" };
  }

  const hosts = expectedHostnames();
  if (hosts.size === 0) {
    return { ok: false, reason: "no_hostnames" };
  }

  let result: SiteverifyResult;
  try {
    const body = new URLSearchParams({
      secret,
      response: options.token,
    });
    if (options.remoteip?.trim()) {
      body.set("remoteip", options.remoteip.trim());
    }

    const response = await fetch(SITEVERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      logger.warn("auth.turnstile.siteverify_http", {
        status: response.status,
      });
      return { ok: false, reason: "siteverify_http" };
    }

    result = (await response.json()) as SiteverifyResult;
  } catch (err) {
    logger.warn("auth.turnstile.siteverify_error", {
      error: err instanceof Error ? err.message : String(err),
    });
    return { ok: false, reason: "siteverify_error" };
  }

  if (result.success !== true) {
    logger.info("auth.turnstile.rejected", {
      action: options.action,
      codes: result["error-codes"] ?? [],
    });
    return { ok: false, reason: "success_false" };
  }

  if (result.action !== options.action) {
    logger.info("auth.turnstile.action_mismatch", {
      expected: options.action,
      got: result.action,
    });
    return { ok: false, reason: "action_mismatch" };
  }

  const hostname = (result.hostname ?? "").toLowerCase();
  if (!hosts.has(hostname)) {
    logger.info("auth.turnstile.hostname_mismatch", {
      hostname,
      allowed: [...hosts],
    });
    return { ok: false, reason: "hostname_mismatch" };
  }

  return { ok: true };
}

/** Siteverify infra failures (HTTP/network/timeout/JSON) — not a rejected challenge. */
export const TURNSTILE_INFRA_FAILURE_REASONS: ReadonlySet<string> = new Set([
  "siteverify_http",
  "siteverify_error",
]);

/** Throw {@link TurnstileError} when siteverify fails and enforcement is on. */
export async function assertTurnstileToken(options: {
  token: unknown;
  action: TurnstileAction;
  remoteip?: string | null;
}): Promise<void> {
  const result = await verifyTurnstileToken(options);
  if (!result.ok) {
    throw new TurnstileError();
  }
}

// ── Magic-link pass cookie (siteverify in a prior request, consume on send) ──

function signPayload(payloadB64: string): string {
  return createHmac("sha256", authSecret())
    .update(payloadB64)
    .digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

/**
 * After successful siteverify for magic-link, mint a short-lived HttpOnly cookie
 * so `sendVerificationRequest` can gate without receiving the raw token again.
 */
export async function issueTurnstilePassCookie(
  action: TurnstileAction,
): Promise<void> {
  if (!(await ensureTurnstileEnforced())) return;

  const payload = Buffer.from(
    JSON.stringify({ action, exp: Date.now() + PASS_TTL_MS }),
    "utf8",
  ).toString("base64url");
  const sig = signPayload(payload);
  const jar = await cookies();
  jar.set(PASS_COOKIE, `${payload}.${sig}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.ceil(PASS_TTL_MS / 1000),
  });
}

/** Clear `captain-turnstile-pass` on the NextAuth Response (ALS consume path). */
export function expiredTurnstilePassCookieHeader(): string {
  const parts = [
    `${TURNSTILE_PASS_COOKIE}=`,
    "Path=/",
    "Max-Age=0",
    "HttpOnly",
    "SameSite=Lax",
  ];
  if (secureAuthCookiesEnabled()) parts.push("Secure");
  return parts.join("; ");
}

export function attachExpiredTurnstilePassCookie(res: Response): Response {
  if (!peekTurnstilePassConsumed()) return res;
  const headers = new Headers(res.headers);
  headers.append("set-cookie", expiredTurnstilePassCookieHeader());
  return new Response(res.body, { status: res.status, headers });
}

/**
 * One-shot: validate and clear the magic-link pass cookie.
 * No-op when Turnstile is not enforced.
 */
export async function consumeTurnstilePassCookie(
  action: TurnstileAction,
): Promise<void> {
  if (!(await ensureTurnstileEnforced())) return;

  markTurnstilePassConsumed();

  const fromAls = peekAuthTurnstilePass();
  let fromJar: string | undefined;
  try {
    const jar = await cookies();
    fromJar = jar.get(PASS_COOKIE)?.value;
    jar.delete(PASS_COOKIE);
  } catch (error) {
    logger.warn("auth.magic_link.turnstile_cookie_store_unavailable", {
      message: error instanceof Error ? error.message : String(error),
    });
  }

  const raw = fromJar || fromAls;
  if (!raw?.includes(".")) {
    logger.warn("auth.magic_link.turnstile_pass_missing", {
      hadJar: Boolean(fromJar),
      hadAls: Boolean(fromAls),
    });
    throw new TurnstileError();
  }

  const [payloadB64, sig] = raw.split(".");
  if (!payloadB64 || !sig || !safeEqual(signPayload(payloadB64), sig)) {
    throw new TurnstileError();
  }

  let parsed: { action?: string; exp?: number };
  try {
    parsed = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8"),
    ) as { action?: string; exp?: number };
  } catch {
    throw new TurnstileError();
  }

  if (
    !isTurnstileAction(parsed.action) ||
    parsed.action !== action ||
    typeof parsed.exp !== "number" ||
    parsed.exp < Date.now()
  ) {
    throw new TurnstileError();
  }
}
