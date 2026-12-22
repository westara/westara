import "server-only";

import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

const TOKEN_VERSION = "v1";
/** Confirm links stop working after 24 hours. */
export const CANCELLATION_CONFIRM_TTL_MS = 24 * 60 * 60 * 1000;
const CLOCK_SKEW_MS = 120_000;
const MAX_TOKEN_LENGTH = 512;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function cancellationConfirmSecret(): string | null {
  const secret = process.env.NEXTAUTH_SECRET ?? process.env.AUTH_SECRET;
  const value = secret?.trim();
  return value ? value : null;
}

export function hashCancellationConfirmToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function issueCancellationConfirmToken(input: {
  cancellationId: string;
  now: Date;
  secret: string;
}): { token: string; tokenHash: string; expiresAt: Date } | null {
  if (!input.secret || !UUID.test(input.cancellationId)) return null;
  const exp = Math.floor(
    (input.now.getTime() + CANCELLATION_CONFIRM_TTL_MS) / 1000,
  );
  const nonce = randomBytes(32).toString("base64url");
  const payload = `${TOKEN_VERSION}.${input.cancellationId}.${exp}.${nonce}`;
  const signature = createHmac("sha256", input.secret)
    .update(payload)
    .digest("base64url");
  const token = `${payload}.${signature}`;
  return {
    token,
    tokenHash: hashCancellationConfirmToken(token),
    expiresAt: new Date(exp * 1000),
  };
}

export function parseCancellationConfirmToken(
  token: string,
  now: Date,
  secret: string | null,
): { cancellationId: string; tokenHash: string; expiresAt: Date } | null {
  const raw = token.trim();
  if (!secret || raw.length < 20 || raw.length > MAX_TOKEN_LENGTH) return null;
  const parts = raw.split(".");
  if (parts.length !== 5) return null;
  const [version, cancellationId, expRaw, nonce, signature] = parts;
  if (
    version !== TOKEN_VERSION ||
    !cancellationId ||
    !UUID.test(cancellationId) ||
    !expRaw ||
    !nonce ||
    !signature
  ) {
    return null;
  }
  const exp = Number(expRaw);
  if (!Number.isInteger(exp) || exp <= 0) return null;
  const expiresAtMs = exp * 1000;
  const remaining = expiresAtMs - now.getTime();
  if (
    remaining <= 0 ||
    remaining > CANCELLATION_CONFIRM_TTL_MS + CLOCK_SKEW_MS
  ) {
    return null;
  }
  const payload = `${version}.${cancellationId}.${expRaw}.${nonce}`;
  const expected = createHmac("sha256", secret)
    .update(payload)
    .digest("base64url");
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right))
    return null;
  return {
    cancellationId,
    tokenHash: hashCancellationConfirmToken(raw),
    expiresAt: new Date(expiresAtMs),
  };
}

export function buildCancellationConfirmUrl(
  baseUrl: string,
  token: string,
): string {
  const url = new URL("/kuendigen/bestaetigen", baseUrl);
  url.searchParams.set("token", token);
  return url.toString();
}
