import { createHmac, timingSafeEqual } from "node:crypto";

import type { CashSnapshotPrevious } from "@/lib/captain/import/cash-snapshot";

/**
 * Server-signed Undo token (no schema, no stored state). The apply path signs
 * what it wrote and what it replaced; Undo accepts only values that match, so
 * a client cannot delete an opening the import did not create or restore an
 * invented amount/date. HMAC over the server auth secret, bound to the actor.
 */
const PURPOSE = "cash_snapshot_undo_v1";
export const CASH_SNAPSHOT_UNDO_TOKEN_TTL_MS = 60 * 60_000;

export type CashSnapshotUndoClaims = {
  accountId: string;
  expected: { balanceEur: number; asOfDate: string };
  previous: CashSnapshotPrevious | null;
};

function canonical(
  actorUserId: string,
  claims: CashSnapshotUndoClaims,
  exp: number,
): string {
  const prev = claims.previous;
  return JSON.stringify([
    PURPOSE,
    actorUserId,
    claims.accountId,
    claims.expected.balanceEur.toFixed(2),
    claims.expected.asOfDate,
    prev
      ? [prev.balanceEur.toFixed(2), prev.asOfDate, prev.notes ?? null]
      : null,
    exp,
  ]);
}

function sign(message: string, secret: string): string {
  return createHmac("sha256", secret).update(message).digest("base64url");
}

export function signCashSnapshotUndoToken(
  actorUserId: string,
  claims: CashSnapshotUndoClaims,
  secret: string,
  nowMs = Date.now(),
): string {
  const exp = nowMs + CASH_SNAPSHOT_UNDO_TOKEN_TTL_MS;
  return `${exp}.${sign(canonical(actorUserId, claims, exp), secret)}`;
}

export function verifyCashSnapshotUndoToken(
  token: string,
  actorUserId: string,
  claims: CashSnapshotUndoClaims,
  secret: string,
  nowMs = Date.now(),
): boolean {
  if (!token || !actorUserId || !secret) return false;
  const dot = token.indexOf(".");
  if (dot <= 0) return false;
  const exp = Number(token.slice(0, dot));
  if (!Number.isFinite(exp) || exp <= nowMs) return false;
  const given = Buffer.from(token.slice(dot + 1), "utf8");
  const want = Buffer.from(
    sign(canonical(actorUserId, claims, exp), secret),
    "utf8",
  );
  return given.length === want.length && timingSafeEqual(given, want);
}
