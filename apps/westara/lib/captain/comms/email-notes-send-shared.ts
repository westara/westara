/**
 * Pure draft-send helpers for product notes.
 * Only `confirmed` captains are eligible. No household or portfolio amounts.
 */

import {
  canSendProductNotes,
  type EmailNotesConsentStatus,
} from "./email-notes-consent-shared";

export const EMAIL_NOTES_DRAFT_SUBJECT_MIN = 4;
export const EMAIL_NOTES_DRAFT_SUBJECT_MAX = 120;
export const EMAIL_NOTES_DRAFT_BODY_MIN = 20;
export const EMAIL_NOTES_DRAFT_BODY_MAX = 4000;
/** Hard cap so one Ops request stays inside a function timeout. */
export const EMAIL_NOTES_DRAFT_SEND_CAP = 50;

export type NotesDraftParseResult =
  | { ok: true; subject: string; body: string }
  | { ok: false; error: string };

export type NotesDraftAudience = {
  eligible: number;
  pending: number;
  withdrawn: number;
  neverAsked: number;
  skippedUnverified: number;
  skippedFixture: number;
  overCap: boolean;
  cap: number;
};

export type NotesDraftPreviewResult = {
  dryRun: true;
  subject: string;
  body: string;
  audience: NotesDraftAudience;
};

export type NotesDraftSendResult = {
  dryRun: false;
  subject: string;
  audience: NotesDraftAudience;
  sent: number;
  skipped: number;
  failed: number;
};

/**
 * Currency or grouped thousands. Calendar dates are stripped first so
 * `13.08.2026` is not read as `8.202`.
 */
const AMOUNT_LIKE =
  /(?:€|\$|£)|(?:\b(?:eur|usd|gbp|aum)\b)|(?:\d{1,3}(?:[.\s]\d{3})+(?:,\d{2})?)|(?:\d+[.,]\d{2}\s*(?:€|\$|£|\b(?:eur|usd|gbp)\b))/i;

const CALENDAR_DATE = /\b\d{1,2}[./]\d{1,2}(?:[./]\d{2,4})?\b/g;

export function notesDraftLooksLikeAmounts(text: string): boolean {
  const withoutDates = text.replace(CALENDAR_DATE, " ");
  return AMOUNT_LIKE.test(withoutDates);
}

export function parseNotesDraftInput(input: {
  subject?: unknown;
  body?: unknown;
}): NotesDraftParseResult {
  if (typeof input.subject !== "string" || typeof input.body !== "string") {
    return { ok: false, error: "Subject and body are required" };
  }
  const subject = input.subject.replace(/\s+/g, " ").trim();
  const body = input.body.replace(/\r\n/g, "\n").trim();
  if (subject.length < EMAIL_NOTES_DRAFT_SUBJECT_MIN) {
    return { ok: false, error: "Subject is too short" };
  }
  if (subject.length > EMAIL_NOTES_DRAFT_SUBJECT_MAX) {
    return { ok: false, error: "Subject is too long" };
  }
  if (body.length < EMAIL_NOTES_DRAFT_BODY_MIN) {
    return { ok: false, error: "Body is too short" };
  }
  if (body.length > EMAIL_NOTES_DRAFT_BODY_MAX) {
    return { ok: false, error: "Body is too long" };
  }
  if (notesDraftLooksLikeAmounts(subject) || notesDraftLooksLikeAmounts(body)) {
    return {
      ok: false,
      error: "Notes cannot include household or portfolio amounts",
    };
  }
  return { ok: true, subject, body };
}

export function isEligibleNotesRecipient(input: {
  status: EmailNotesConsentStatus;
  email: string | null | undefined;
  emailVerified: boolean;
  emailAtConsent: string | null | undefined;
}): boolean {
  if (!canSendProductNotes(input.status)) return false;
  const email = input.email?.trim().toLowerCase();
  if (!email) return false;
  if (!input.emailVerified) return false;
  const atConsent = input.emailAtConsent?.trim().toLowerCase();
  if (atConsent && atConsent !== email) return false;
  return true;
}

export function assertNotesDraftSendReady(input: {
  eligibleCount: number;
  confirmCount: number | null | undefined;
  cap?: number;
}): { ok: true } | { ok: false; error: string } {
  const cap = input.cap ?? EMAIL_NOTES_DRAFT_SEND_CAP;
  if (input.eligibleCount <= 0) {
    return { ok: false, error: "No confirmed tenants to send to" };
  }
  if (input.eligibleCount > cap) {
    return {
      ok: false,
      error: `Confirmed audience exceeds send cap (${cap})`,
    };
  }
  if (input.confirmCount == null) {
    return { ok: false, error: "Preview the audience first" };
  }
  if (input.confirmCount !== input.eligibleCount) {
    return { ok: false, error: "Audience changed — preview again" };
  }
  return { ok: true };
}

export function escapeNotesDraftHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Operator plaintext → escaped HTML paragraphs. */
export function notesDraftBodyToHtml(text: string): string {
  const blocks = text
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);
  return blocks
    .map((block) => {
      const lines = escapeNotesDraftHtml(block).replaceAll("\n", "<br />");
      return `<p style="margin:0 0 12px;">${lines}</p>`;
    })
    .join("\n");
}

export function buildNotesDraftAudience(input: {
  eligible: number;
  pending: number;
  withdrawn: number;
  neverAsked: number;
  skippedUnverified: number;
  skippedFixture: number;
  cap?: number;
}): NotesDraftAudience {
  const cap = input.cap ?? EMAIL_NOTES_DRAFT_SEND_CAP;
  return {
    eligible: input.eligible,
    pending: input.pending,
    withdrawn: input.withdrawn,
    neverAsked: input.neverAsked,
    skippedUnverified: input.skippedUnverified,
    skippedFixture: input.skippedFixture,
    overCap: input.eligible > cap,
    cap,
  };
}
