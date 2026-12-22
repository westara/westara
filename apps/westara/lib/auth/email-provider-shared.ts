/** Client-safe Resend / transactional email env checks (no secrets). */

import {
  EMAIL_LANES,
  isLegacyApexTransactionalFrom,
  isNoreplyFromAddress,
  isTransactionalBounceFrom,
} from "@/lib/email/email-lanes-shared";

const RESEND_SANDBOX_FROM = "resend.dev";

/** Human inbox that receives replies to app mail (a Zoho alias). */
export const WESTARA_TRANSACTIONAL_REPLY_TO = "support@westara.io";

/** Legacy apex From — still accepted. Live header is mail.westara.io. */
export const WESTARA_TRANSACTIONAL_FROM_EXAMPLE =
  "Westara <notifications@westara.io>";

/** Live transactional From — verified Resend domain `mail.westara.io`. */
export const WESTARA_TRANSACTIONAL_FROM_TARGET =
  EMAIL_LANES.transactional.fromExample;

/**
 * Bounce / MAIL FROM host. Not a verified Resend From unless `send.westara.io`
 * is added as its own domain. Kept so we can detect a mis-set EMAIL_FROM.
 */
export const WESTARA_TRANSACTIONAL_SEND_HOST_FROM =
  "Westara <noreply@send.westara.io>";

/**
 * Retry envelope when Resend rejects `@send.westara.io` as unverified.
 * Same identity as {@link WESTARA_TRANSACTIONAL_FROM_EXAMPLE}.
 */
export const WESTARA_TRANSACTIONAL_FROM_UNVERIFIED_FALLBACK =
  WESTARA_TRANSACTIONAL_FROM_EXAMPLE;

/** Ops support replies — display Support; header on verified westara.io. */
export const WESTARA_SUPPORT_FROM = "Westara Support <support@westara.io>";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Origin for /brand/* in outbound HTML. Skips localhost so Resend mail
 * never embeds http://localhost lockup URLs.
 */
export function resolvePublicEmailAssetOrigin(input: {
  nextAuthUrl?: string | null;
  authUrl?: string | null;
}): string {
  const fallback = "https://app.westara.io";
  for (const raw of [input.nextAuthUrl, input.authUrl, fallback]) {
    const trimmed = raw?.trim();
    if (!trimmed) continue;
    try {
      const url = new URL(
        trimmed.includes("://") ? trimmed : `https://${trimmed}`,
      );
      if (url.protocol !== "http:" && url.protocol !== "https:") continue;
      const host = url.hostname.toLowerCase();
      if (LOOPBACK_HOSTS.has(host) || host.endsWith(".local")) continue;
      return url.origin;
    } catch {
      // try the next candidate
    }
  }
  return fallback;
}

/** Domains Resend (and most ESPs) refuse; Playwright fixtures use these heavily. */
const E2E_FAKE_EMAIL_DOMAINS = new Set([
  "example.com",
  "example.org",
  "example.net",
  "test",
  "localhost",
  "invalid",
]);

export function isValidResendApiKey(value: string | null | undefined): boolean {
  const trimmed = value?.trim();
  return Boolean(trimmed?.startsWith("re_"));
}

/**
 * Env slice for E2E outbound email bypass.
 * Narrow type so unit tests need not satisfy Next's full ProcessEnv (NODE_ENV).
 */
export type E2eEmailBypassEnv = {
  E2E_SKIP_RATE_LIMITS?: string | undefined;
};

/**
 * True when Playwright E2E harness is running (`E2E_SKIP_RATE_LIMITS` from
 * `playwright.config` webServer env) and the recipient is a reserved/test
 * domain that transactional providers reject (e.g. `@example.com`).
 *
 * Callers should no-op outbound send instead of failing registration flows.
 * Never true in normal production traffic (flag unset).
 */
export function shouldBypassOutboundEmailForE2e(
  to: string | string[] | null | undefined,
  // Cast: Next ProcessEnv requires NODE_ENV and may omit custom keys from the type.
  env: E2eEmailBypassEnv = process.env as E2eEmailBypassEnv,
): boolean {
  if (env.E2E_SKIP_RATE_LIMITS !== "true") return false;

  const recipients = (Array.isArray(to) ? to : [to ?? ""])
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  if (recipients.length === 0) return false;

  return recipients.every((email) => {
    const at = email.lastIndexOf("@");
    if (at < 0) return false;
    const domain = email.slice(at + 1);
    if (E2E_FAKE_EMAIL_DOMAINS.has(domain)) return true;
    // Local-part fixtures also use e2e-*@… on non-fake domains sometimes;
    // keep bypass domain-only so real addresses still exercise Resend.
    return false;
  });
}

/** True when the configured sender can only reach the Resend account owner. */
export function isResendSandboxFromAddress(
  emailFrom: string | null | undefined,
): boolean {
  const normalized = emailFrom?.trim().toLowerCase() ?? "";
  if (!normalized) return true;
  return normalized.includes(`@${RESEND_SANDBOX_FROM}`);
}

export function resolveEmailFromAddress(
  emailFrom: string | null | undefined,
): string {
  const trimmed = emailFrom?.trim();
  if (trimmed) return trimmed;
  return "Westara <onboarding@resend.dev>";
}

export function resolveEmailReplyTo(
  replyTo: string | null | undefined,
): string {
  const trimmed = replyTo?.trim();
  return trimmed || WESTARA_TRANSACTIONAL_REPLY_TO;
}

/** Drop empty Bcc and addresses already on To (Resend rejects To=Bcc). */
export function normalizeEmailBcc(
  bcc: string | string[] | undefined,
  to: string | string[],
): string | string[] | undefined {
  if (bcc == null) return undefined;
  const toSet = new Set(
    (Array.isArray(to) ? to : [to])
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean),
  );
  const list = (Array.isArray(bcc) ? bcc : [bcc])
    .map((value) => value.trim())
    .filter((value) => value.length > 0 && !toSet.has(value.toLowerCase()));
  if (list.length === 0) return undefined;
  return list.length === 1 ? list[0] : list;
}

/**
 * When Resend says the send host is not verified, retry from the apex
 * (DKIM-aligned there). Null when the error is something else.
 */
export function fallbackFromIfSendHostUnverified(
  from: string,
  errorMessage: string | null | undefined,
): string | null {
  const message = errorMessage?.toLowerCase() ?? "";
  if (!message.includes("not verified")) return null;
  if (!isTransactionalBounceFrom(from)) return null;
  return WESTARA_TRANSACTIONAL_FROM_UNVERIFIED_FALLBACK;
}

/** True when From is exactly `@westara.io` (not `mail.`, `send.`, or `news.`). */
export function usesApexHumanMailFrom(
  emailFrom: string | null | undefined,
): boolean {
  return isLegacyApexTransactionalFrom(emailFrom);
}

export type SaaSEmailDeliveryEnvInput = {
  resendApiKey?: string | null;
  emailFrom?: string | null;
};

export function collectSaaSEmailDeliveryEnvIssues(
  input: SaaSEmailDeliveryEnvInput,
): { warnings: string[]; errors: string[] } {
  const warnings: string[] = [];
  const errors: string[] = [];

  if (!isValidResendApiKey(input.resendApiKey)) {
    errors.push(
      "RESEND_API_KEY missing or invalid — verification and magic-link email will fail",
    );
    return { warnings, errors };
  }

  const from = resolveEmailFromAddress(input.emailFrom);
  if (!input.emailFrom?.trim()) {
    warnings.push(
      "EMAIL_FROM unset — defaulting to Resend sandbox sender (onboarding@resend.dev)",
    );
  }
  if (isResendSandboxFromAddress(from)) {
    warnings.push(
      "EMAIL_FROM uses Resend sandbox (onboarding@resend.dev) — outbound email only delivers to the Resend account owner",
    );
  }
  if (isTransactionalBounceFrom(from)) {
    warnings.push(
      "EMAIL_FROM uses @send.westara.io — Resend rejects that From unless send.westara.io is its own verified domain; the send host on the westara.io domain is MAIL FROM / bounce only",
    );
  }
  if (isNoreplyFromAddress(from)) {
    warnings.push(
      "EMAIL_FROM uses a no-reply local-part — Resend Insights: use notifications@ (replies still go to support@ via Reply-To)",
    );
  }

  return { warnings, errors };
}
