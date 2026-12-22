/**
 * Signed "Das war ich nicht" link token (Legal NOTES §9).
 * `v1.<requestId>.<expiresUnix>.<hmac>` — HMAC-SHA256 with the auth secret,
 * expiring; single use is enforced by `objected_at` on the row (the first
 * use records the objection, later uses only report "already recorded").
 */
import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

/** Link validity. Ordinary cancellations run ≥ 1 month, so 30 days covers them. */
export const CONTRACT_OBJECTION_TOKEN_TTL_DAYS = 30;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sign(id: string, exp: number, secret: string): string {
  return createHmac("sha256", secret)
    .update(`westara-contract-objection:v1:${id}:${exp}`)
    .digest("base64url");
}

export function contractObjectionExpiry(from: Date): Date {
  return new Date(
    from.getTime() + CONTRACT_OBJECTION_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  );
}

export function createContractObjectionToken(
  requestId: string,
  expiresAt: Date,
  secret: string,
): string {
  const exp = Math.floor(expiresAt.getTime() / 1000);
  return `v1.${requestId}.${exp}.${sign(requestId, exp, secret)}`;
}

export type ContractObjectionTokenCheck =
  | { ok: true; requestId: string; expiresAt: Date }
  | { ok: false; reason: "invalid" | "expired" };

export function verifyContractObjectionToken(
  token: string | null | undefined,
  secret: string,
  now: Date,
): ContractObjectionTokenCheck {
  const parts = (token ?? "").trim().split(".");
  if (parts.length !== 4 || parts[0] !== "v1") {
    return { ok: false, reason: "invalid" };
  }
  const [, id = "", expRaw = "", sig = ""] = parts;
  const exp = Number(expRaw);
  if (!UUID_RE.test(id) || !Number.isSafeInteger(exp) || exp <= 0) {
    return { ok: false, reason: "invalid" };
  }
  const expected = Buffer.from(sign(id, exp, secret));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    return { ok: false, reason: "invalid" };
  }
  if (exp * 1000 < now.getTime()) return { ok: false, reason: "expired" };
  return { ok: true, requestId: id, expiresAt: new Date(exp * 1000) };
}
