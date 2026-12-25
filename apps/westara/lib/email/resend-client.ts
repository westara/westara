import "server-only";

import { Resend } from "resend";

import {
  fallbackFromIfSendHostUnverified,
  isValidResendApiKey,
  normalizeEmailBcc,
  resolveEmailFromAddress,
  resolveEmailReplyTo,
  shouldBypassOutboundEmailForE2e,
} from "@/lib/auth/email-provider-shared";
import type { DemoMailActor } from "@/lib/demo/demo-mail-actor";
import { isSovereign } from "@/lib/deployment/mode";
import { addressesIncludeDemo } from "@/lib/email/demo-mail-addresses";
import { logger } from "@/lib/logger";

/**
 * Resend vendor adapter — sole module that constructs the Resend SDK.
 * Auth, household invites, and alerts call this instead of importing `resend`.
 */

export const RESEND_SEND_RETRY_LIMIT = 2;
export const RESEND_SEND_RETRY_BACKOFF_MS = 200;

export type ResendSendErrorLike = {
  name?: string;
  message?: string;
  statusCode?: number | null;
};

export type ResendSendAttempt = {
  data?: { id?: string } | null;
  error?: ResendSendErrorLike | null;
};

/** Retry 429 and 5xx only. 4xx (including unverified domain) is not retryable. */
export function isRetryableResendSendError(
  error: ResendSendErrorLike | null | undefined,
): boolean {
  if (!error) return false;
  const status = error.statusCode;
  if (status === 429) return true;
  if (typeof status === "number" && status >= 500 && status < 600) return true;
  const blob = `${error.name ?? ""} ${error.message ?? ""}`.toLowerCase();
  return (
    blob.includes("too many requests") ||
    blob.includes("rate limit") ||
    blob.includes("internal_server") ||
    blob.includes("internal server")
  );
}

export async function sendResendWithRetries(
  send: () => Promise<ResendSendAttempt>,
  sleep: (ms: number) => Promise<void> = (ms) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    }),
): Promise<ResendSendAttempt> {
  let last: ResendSendAttempt = { error: { message: "No send attempt" } };
  for (let attempt = 0; attempt <= RESEND_SEND_RETRY_LIMIT; attempt += 1) {
    if (attempt > 0) {
      await sleep(RESEND_SEND_RETRY_BACKOFF_MS * attempt);
    }
    last = await send();
    if (!last.error) return last;
    if (!isRetryableResendSendError(last.error)) return last;
  }
  return last;
}

export type CaptainEmailPayload = {
  to: string | string[];
  subject: string;
  html?: string;
  text?: string;
  /** Defaults to resolveEmailFromAddress(EMAIL_FROM). */
  from?: string;
  /** Defaults to EMAIL_REPLY_TO or support@westara.io. */
  replyTo?: string;
  /** Optional Bcc (e.g. support@ so Zoho has a copy). */
  bcc?: string | string[];
  /** Optional Cc. */
  cc?: string | string[];
  /** Captain or household the send is on behalf of. */
  actor?: DemoMailActor;
  /** Extra RFC headers (e.g. List-Unsubscribe). */
  headers?: Record<string, string>;
};

export type CaptainEmailResult =
  | { ok: true }
  | { ok: false; error: string; configured: boolean };

let resendClient: Resend | undefined;

/**
 * Self-hosted (sovereign) installs send no email at all: Resend is never
 * constructed and RESEND_API_KEY is never read, whatever the env says.
 */
export function isResendConfigured(): boolean {
  if (isSovereign()) return false;
  return isValidResendApiKey(process.env.RESEND_API_KEY);
}

/** Lazy singleton; null when RESEND_API_KEY is missing/invalid. */
export function getResendClient(): Resend | null {
  if (!isResendConfigured()) return null;
  if (!resendClient) {
    resendClient = new Resend(process.env.RESEND_API_KEY?.trim());
  }
  return resendClient;
}

/** Test helper — reset between Vitest cases. */
export function resetResendClientForTests(): void {
  resendClient = undefined;
}

/** Resolve From / Reply-To / Bcc without calling Resend (unit-tested). */
export function resolveCaptainEmailHeaders(payload: CaptainEmailPayload): {
  from: string;
  replyTo: string;
  bcc: string | string[] | undefined;
} {
  return {
    from:
      payload.from?.trim() || resolveEmailFromAddress(process.env.EMAIL_FROM),
    replyTo: resolveEmailReplyTo(payload.replyTo ?? process.env.EMAIL_REPLY_TO),
    bcc: normalizeEmailBcc(payload.bcc, payload.to),
  };
}

function payloadTouchesDemo(payload: CaptainEmailPayload): boolean {
  return (
    addressesIncludeDemo(payload.to) ||
    addressesIncludeDemo(payload.cc) ||
    addressesIncludeDemo(payload.bcc) ||
    addressesIncludeDemo(payload.replyTo) ||
    addressesIncludeDemo(payload.from) ||
    addressesIncludeDemo(payload.actor?.email)
  );
}

export async function sendCaptainEmail(
  payload: CaptainEmailPayload,
): Promise<CaptainEmailResult> {
  // Sovereign: no outbound email. Return before reading EMAIL_FROM /
  // EMAIL_REPLY_TO or touching the demo and E2E paths.
  if (isSovereign()) {
    return {
      ok: false,
      error: "Email provider is not configured",
      configured: false,
    };
  }
  // Demo logins must not look like a successful send. This runs before the
  // E2E bypass, which returns ok: true without calling Resend.
  const headers = resolveCaptainEmailHeaders(payload);
  const actorBlocked =
    payload.actor?.householdId || payload.actor?.userId
      ? await import("@/lib/demo/demo-mail-actor").then((mod) =>
          mod.demoActorIsBlocked(payload.actor ?? {}),
        )
      : false;
  if (
    payloadTouchesDemo(payload) ||
    addressesIncludeDemo(headers.from) ||
    addressesIncludeDemo(headers.replyTo) ||
    addressesIncludeDemo(headers.bcc) ||
    actorBlocked
  ) {
    logger.info("email.demo_blocked", { blocked: true });
    return { ok: false, error: "DEMO_MAIL_BLOCKED", configured: true };
  }

  // Playwright E2E uses @example.com (and similar) — Resend rejects these even
  // with a valid API key. Skip the network call when the E2E harness flag is set.
  if (shouldBypassOutboundEmailForE2e(payload.to)) {
    logger.info("email.e2e_bypass", {
      to: payload.to,
      subject: payload.subject,
    });
    return { ok: true };
  }

  const resend = getResendClient();
  if (!resend) {
    return {
      ok: false,
      error: "Email provider is not configured",
      configured: false,
    };
  }

  const { from, replyTo, bcc } = headers;

  // Resend CreateEmailOptions is a discriminated union (html | text | react | template).
  const content =
    payload.html != null && payload.html.length > 0
      ? {
          html: payload.html,
          ...(payload.text != null ? { text: payload.text } : {}),
        }
      : { text: payload.text ?? "" };

  const sendArgs = {
    from,
    to: payload.to,
    replyTo,
    ...(payload.cc ? { cc: payload.cc } : {}),
    ...(bcc ? { bcc } : {}),
    ...(payload.headers ? { headers: payload.headers } : {}),
    subject: payload.subject,
    ...content,
  };

  let activeArgs = sendArgs;
  let result = await sendResendWithRetries(() =>
    resend.emails.send(activeArgs),
  );

  if (result.error) {
    const fallbackFrom = fallbackFromIfSendHostUnverified(
      from,
      result.error.message ?? String(result.error),
    );
    if (fallbackFrom) {
      logger.warn("email.send_host_unverified_fallback", {
        from,
        fallbackFrom,
        error: result.error.message ?? String(result.error),
      });
      activeArgs = { ...sendArgs, from: fallbackFrom };
      result = await sendResendWithRetries(() =>
        resend.emails.send(activeArgs),
      );
    }
  }

  if (result.error) {
    return {
      ok: false,
      error: result.error.message ?? String(result.error),
      configured: true,
    };
  }

  logger.info("email.sent", {
    subject: payload.subject,
    messageId: result.data?.id ?? null,
  });
  return { ok: true };
}
