import "server-only";

import { createHash, createHmac } from "node:crypto";
import { and, eq } from "drizzle-orm";

import { withOwnerDb } from "@/lib/db";
import { emailConsent } from "@/lib/db/domain-schema";

import {
  buildNotesUnsubscribeApiUrl,
  buildNotesUnsubscribeUrl,
  EMAIL_NOTES_CHANNEL,
  EMAIL_NOTES_CONSENT_VERSION,
  isSafeNotesToken,
} from "./email-notes-consent-shared";

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Same token for every mail of this consent generation. 64 hex chars. */
export function stableNotesUnsubscribeToken(input: {
  userId: string;
  consentVersion: string;
  secret: string;
}): string {
  return createHmac("sha256", input.secret)
    .update(`westara-notes-unsub:v1:${input.userId}:${input.consentVersion}`)
    .digest("hex");
}

export function notesUnsubscribeTokenForRow(
  userId: string,
  consentVersion: string | null,
): string | null {
  const secret = process.env.NEXTAUTH_SECRET ?? process.env.AUTH_SECRET;
  if (!secret) return null;
  return stableNotesUnsubscribeToken({
    userId,
    consentVersion: consentVersion ?? EMAIL_NOTES_CONSENT_VERSION,
    secret,
  });
}

export type NotesUnsubscribeLinks = {
  pageUrl: string;
  apiUrl: string;
};

/**
 * One unsubscribe token per consent generation. Later mails reuse it.
 * A legacy random hash is replaced once, then left alone.
 */
export async function issueNotesUnsubscribeUrl(
  userId: string,
  baseUrl: string,
): Promise<NotesUnsubscribeLinks | null> {
  const row = await withOwnerDb(async (db) => {
    const [found] = await db
      .select({
        status: emailConsent.status,
        consentVersion: emailConsent.consentVersion,
        unsubscribeTokenHash: emailConsent.unsubscribeTokenHash,
      })
      .from(emailConsent)
      .where(
        and(
          eq(emailConsent.userId, userId),
          eq(emailConsent.channel, EMAIL_NOTES_CHANNEL),
        ),
      )
      .limit(1);
    return found ?? null;
  });
  if (!row) return null;
  if (row.status !== "confirmed") return null;
  const token = notesUnsubscribeTokenForRow(userId, row.consentVersion);
  if (!token) return null;
  const nextHash = hashToken(token);
  if (row.unsubscribeTokenHash !== nextHash) {
    const now = new Date();
    const aligned = await withOwnerDb(async (db) => {
      const rows = await db
        .update(emailConsent)
        .set({ unsubscribeTokenHash: nextHash, updatedAt: now })
        .where(
          and(
            eq(emailConsent.userId, userId),
            eq(emailConsent.channel, EMAIL_NOTES_CHANNEL),
            eq(emailConsent.status, "confirmed"),
          ),
        )
        .returning({ id: emailConsent.id });
      return rows[0] ?? null;
    });
    if (!aligned) return null;
  }
  return {
    pageUrl: buildNotesUnsubscribeUrl(baseUrl, token),
    apiUrl: buildNotesUnsubscribeApiUrl(baseUrl, token),
  };
}

export type NotesUnsubPeek = "active" | "already" | "invalid";

/** Read-only. GET must not withdraw (link scanners). */
export async function peekNotesUnsubscribeToken(
  token: string,
): Promise<NotesUnsubPeek> {
  if (!isSafeNotesToken(token)) return "invalid";
  const hashed = hashToken(token.trim());
  const row = await withOwnerDb(async (db) => {
    const [found] = await db
      .select({ status: emailConsent.status })
      .from(emailConsent)
      .where(
        and(
          eq(emailConsent.unsubscribeTokenHash, hashed),
          eq(emailConsent.channel, EMAIL_NOTES_CHANNEL),
        ),
      )
      .limit(1);
    return found ?? null;
  });
  if (!row) return "invalid";
  if (row.status === "withdrawn") return "already";
  if (row.status === "pending" || row.status === "confirmed") return "active";
  return "invalid";
}
