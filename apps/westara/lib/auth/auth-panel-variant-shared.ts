/**
 * Pure server/client selector for the left panel on `/sign-up` and `/login`.
 *
 * - `selfHosted`: non-SaaS install (no public signup, no trial, no prices).
 * - `aiClient`: Cloud request originating from an MCP / AI-client OAuth flow.
 * - `signupOffer`: default Cloud signup when a trial is active.
 * - `brand`: Cloud login fallback (sample net worth).
 */
export type AuthPanelVariant =
  | "signupOffer"
  | "aiClient"
  | "selfHosted"
  | "brand";

export function isMcpAuthOrigin(args: {
  callbackUrl?: string | null;
  via?: string | null;
}): boolean {
  const via = args.via?.trim().toLowerCase() ?? "";
  if (via === "mcp") return true;
  const cb = args.callbackUrl?.trim() ?? "";
  return cb.startsWith("/oauth/authorize") || cb.startsWith("/mcp");
}

export function resolveAuthPanelVariant(args: {
  isSaas: boolean;
  isSignUpPage: boolean;
  trialDays?: number;
  callbackUrl?: string | null;
  via?: string | null;
}): AuthPanelVariant {
  if (!args.isSaas) return "selfHosted";
  if (isMcpAuthOrigin({ callbackUrl: args.callbackUrl, via: args.via })) {
    return "aiClient";
  }
  if (args.isSignUpPage && (args.trialDays ?? 0) > 0) return "signupOffer";
  return "brand";
}
