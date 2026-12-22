import { createHash, randomBytes } from "node:crypto";

/** 32 bytes, base64url, no padding. The raw value is shown once and never stored. */
const TOKEN_BYTES = 32;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function generateTradingViewToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

export function hashTradingViewToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function tradingViewTokenHint(token: string): string {
  return token.slice(-4);
}

export function isPlausibleTradingViewToken(token: string): boolean {
  return TOKEN_PATTERN.test(token);
}

export function tradingViewPublicOrigin(env: {
  nextAuthUrl?: string | null;
  authUrl?: string | null;
}): string {
  const raw = env.nextAuthUrl?.trim() || env.authUrl?.trim() || "";
  if (!raw) return "http://localhost:3003";
  try {
    return new URL(raw).origin;
  } catch {
    return "http://localhost:3003";
  }
}

export function tradingViewWebhookUrl(origin: string, token: string): string {
  const base = origin.replace(/\/$/, "");
  return `${base}/api/webhooks/tradingview/${token}`;
}
