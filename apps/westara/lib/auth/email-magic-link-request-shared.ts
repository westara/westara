import { randomBytes } from "node:crypto";

/**
 * Magic-link *request* policy (not link consumption).
 * Turnstile failure, a spent budget, and a closed-registration or invite
 * deny all happen before any mailbox-specific response. A spent budget and
 * a gate deny share one neutral outcome so neither reveals whether the
 * address exists.
 *
 * A real send lets NextAuth continue (`true`). NextAuth then builds
 * `{ url: "<base>/verify-request?provider=email&type=email" }` and mails.
 * A string return becomes that same JSON `url` and skips the mailer
 * (`next-auth` `core/routes/signin.js`). Neutral branches return that URL
 * and do not mail. The Email provider in `config.ts` keeps the default id
 * `email`.
 */

/** Floor so a deny is not instant next to a send. Does not wait on mail. */
export const MAGIC_LINK_NEUTRAL_FLOOR_MS = 400;

const DEFAULT_NEXTAUTH_BASE = "http://localhost:3000/api/auth";

export type EmailVerificationRequestDecision =
  | { kind: "turnstile_failed" }
  | { kind: "neutral" }
  | { kind: "send" };

export function decideEmailVerificationRequest(input: {
  turnstileOk: boolean;
  emailBudgetOk: boolean;
  ipBudgetOk: boolean;
  gateOk: boolean;
}): EmailVerificationRequestDecision {
  if (!input.turnstileOk) return { kind: "turnstile_failed" };
  if (!input.emailBudgetOk || !input.ipBudgetOk) return { kind: "neutral" };
  if (!input.gateOk) return { kind: "neutral" };
  return { kind: "send" };
}

/**
 * Applies the request order: budgets first, and the closed-registration
 * gate is loaded only when both budgets still have room. `loadGate` must
 * be the first existence lookup.
 */
export async function resolveEmailVerificationRequest(input: {
  emailBudgetOk: boolean;
  ipBudgetOk: boolean;
  loadGate: () => Promise<boolean>;
}): Promise<"neutral" | "send"> {
  const budget = decideEmailVerificationRequest({
    turnstileOk: true,
    emailBudgetOk: input.emailBudgetOk,
    ipBudgetOk: input.ipBudgetOk,
    gateOk: true,
  });
  if (budget.kind !== "send") return "neutral";
  const gateOk = await input.loadGate();
  const gated = decideEmailVerificationRequest({
    turnstileOk: true,
    emailBudgetOk: true,
    ipBudgetOk: true,
    gateOk,
  });
  return gated.kind === "send" ? "send" : "neutral";
}

/**
 * NextAuth `detectOrigin` + `parseUrl`: `NEXTAUTH_URL` wins. A bare origin
 * gets `/api/auth`. This is the base a real email send prefixes.
 */
export function nextAuthApiBase(input: {
  nextAuthUrl?: string;
  vercel?: string;
  authTrustHost?: string;
  forwardedHost?: string | null;
  forwardedProto?: string | null;
}): string {
  const configured = input.nextAuthUrl?.trim();
  if (configured) return authBaseFromOrigin(configured);
  if ((input.vercel || input.authTrustHost) && input.forwardedHost?.trim()) {
    const proto = input.forwardedProto === "http" ? "http" : "https";
    return authBaseFromOrigin(`${proto}://${input.forwardedHost.trim()}`);
  }
  return DEFAULT_NEXTAUTH_BASE;
}

function authBaseFromOrigin(raw: string): string {
  const href = raw.startsWith("http") ? raw : `https://${raw}`;
  const url = new URL(href);
  const path = (url.pathname === "/" ? "/api/auth" : url.pathname).replace(
    /\/$/,
    "",
  );
  return `${url.origin}${path}`;
}

/** JSON `url` NextAuth returns after `sendVerificationRequest` succeeds. */
export function emailVerifyRequestJsonUrl(authBase: string): string {
  const params = new URLSearchParams({
    provider: "email",
    type: "email",
  });
  return `${authBase.replace(/\/$/, "")}/verify-request?${params.toString()}`;
}

/**
 * `signIn` return for a magic-link request. `true` lets NextAuth mail and
 * emit `clientUrl`. A neutral outcome returns `clientUrl` itself so the
 * JSON body matches and the mailer does not run.
 */
export function magicLinkSignInFromOutcome(input: {
  outcome: "send" | "neutral";
  authBase: string;
}): { signInReturn: true | string; clientUrl: string; mail: boolean } {
  const clientUrl = emailVerifyRequestJsonUrl(input.authBase);
  if (input.outcome === "neutral") {
    return { signInReturn: clientUrl, clientUrl, mail: false };
  }
  return { signInReturn: true, clientUrl, mail: true };
}

/**
 * Same token-sized work NextAuth does before mailing, then pad to a fixed
 * floor. Never calls the mailer. Time already spent (Turnstile, budgets,
 * gate) counts toward the floor.
 */
export async function equalizeMagicLinkNeutralTiming(input?: {
  startedAt?: number;
  now?: () => number;
  floorMs?: number;
  sleep?: (ms: number) => Promise<void>;
  tokenWork?: () => void;
}): Promise<void> {
  const tokenWork =
    input?.tokenWork ??
    (() => {
      randomBytes(32);
    });
  tokenWork();
  const floor = input?.floorMs ?? MAGIC_LINK_NEUTRAL_FLOOR_MS;
  const startedAt = input?.startedAt ?? Date.now();
  const elapsed = (input?.now ?? Date.now)() - startedAt;
  const remaining = floor - elapsed;
  if (remaining <= 0) return;
  const sleep =
    input?.sleep ??
    ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  await sleep(remaining);
}
