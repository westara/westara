/**
 * Staff reply and internal note for a Hilfe & Kontakt ticket.
 * The note never becomes a mail. The reply is one mail, then it is locked.
 */

import {
  buildWestaraEmailDocumentHtml,
  buildWestaraEmailParagraphHtml,
  escapeEmailHtml,
  WESTARA_BRAND,
  WESTARA_EMAIL_LAYOUT,
  WESTARA_EMAIL_STYLE,
} from "@captain/brand-shared";

export const OPS_SUPPORT_REPLY_MAX = 5000;
/**
 * An unsent reply blocks a second send until this age.
 * 20 minutes is past the platform maximum function duration (800s), so the
 * first send is no longer running when the row is treated as abandoned.
 */
export const OPS_SUPPORT_REPLY_LOCK_MS = 20 * 60 * 1000;

export type OpsSupportReplyGate = "clear" | "locked" | "stale";

const MAIL_ADDRESS = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function opsSupportReplyBody(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const body = value.trim();
  if (!body || body.length > OPS_SUPPORT_REPLY_MAX) return null;
  return body;
}

export function parseOpsSupportReply(value: unknown): { body: string } | null {
  if (!value || typeof value !== "object") return null;
  const body = opsSupportReplyBody((value as { body?: unknown }).body);
  if (!body) return null;
  return { body };
}

/**
 * A recent unsent reply blocks a second send.
 * An abandoned row, older than the platform maximum duration, can be dropped.
 */
export function opsSupportReplyGate(
  unsentCreatedAt: string | null,
  now: Date,
): OpsSupportReplyGate {
  if (!unsentCreatedAt) return "clear";
  const at = new Date(unsentCreatedAt).getTime();
  if (!Number.isFinite(at)) return "stale";
  if (now.getTime() - at < OPS_SUPPORT_REPLY_LOCK_MS) return "locked";
  return "stale";
}

export function opsSupportReplyAddress(email: string): string | null {
  const trimmed = email.trim();
  if (!MAIL_ADDRESS.test(trimmed) || trimmed.length > 320) return null;
  return trimmed;
}

export function opsSupportReplySubject(subject: string, ref: string): string {
  const clean = subject.replace(/\s+/g, " ").trim();
  const suffix = ` (${ref})`;
  const max = 120 - "Re: ".length - suffix.length;
  const head =
    clean.length <= max
      ? clean
      : `${clean.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
  return `Re: ${head}${suffix}`;
}

function quoteHtml(label: string, preview: string): string {
  return `<p style="${WESTARA_EMAIL_STYLE.section}">${escapeEmailHtml(label)}</p><blockquote style="margin:0;padding:14px 16px;border-left:3px solid ${WESTARA_BRAND.goldCta};background:${WESTARA_EMAIL_LAYOUT.canvas};color:${WESTARA_EMAIL_LAYOUT.ink};font-family:${WESTARA_EMAIL_LAYOUT.fontFamily};font-size:14px;line-height:1.55;text-align:left;">${escapeEmailHtml(preview)}</blockquote>`;
}

function preview(body: string, max: number): string {
  const line = body.replace(/\s+/g, " ").trim();
  if (line.length <= max) return line;
  return `${line.slice(0, max - 1).trimEnd()}…`;
}

export function buildOpsSupportReplyEmail(input: {
  assetOrigin: string;
  locale: string;
  ref: string;
  subject: string;
  reply: string;
  original: string;
  legalFooterHtml?: string;
}): { subject: string; html: string; text: string } {
  const de = input.locale.toLowerCase().startsWith("de");
  const quotedLabel = de ? "Deine Nachricht" : "Your message";
  const signoff = "Westara Support";
  const reply = input.reply.replace(/\s+$/g, "").trim();
  const original = preview(input.original, 800);
  const refLine = input.ref;
  const html = buildWestaraEmailDocumentHtml({
    assetOrigin: input.assetOrigin,
    align: "left",
    preheader: preview(reply, 140),
    legalFooterHtml: input.legalFooterHtml,
    bodyHtml: `${buildWestaraEmailParagraphHtml(escapeEmailHtml(reply))}${quoteHtml(quotedLabel, original)}<p style="${WESTARA_EMAIL_STYLE.whisper}">${escapeEmailHtml(`${signoff} · ${refLine}`)}</p>`,
  });
  const text = [
    reply,
    "",
    quotedLabel,
    original,
    "",
    `${signoff} · ${refLine}`,
  ].join("\n");
  return {
    subject: opsSupportReplySubject(input.subject, input.ref),
    html,
    text,
  };
}
