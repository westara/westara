/**
 * Support-desk helpers for ops feedback: parse embedded support meta,
 * clean user message, mailto reply builders, queue navigation, page areas.
 */

import {
  buildWestaraEmailDocumentHtml,
  escapeEmailHtml,
  WESTARA_EMAIL_LAYOUT,
  WESTARA_EMAIL_STYLE,
} from "@captain/brand-shared";

import type { OpsFeedbackStatus } from "@/lib/ops/feedback-inbox-shared";
import { feedbackBodyPreview } from "@/lib/ops/feedback-inbox-shared";
import { formatOpsWhenCompact } from "@/lib/ops/ops-time-shared";

export type ParsedFeedbackBody = {
  /** Body without Support reference / Page header lines. */
  userMessage: string;
  supportRequestId: string | null;
  /** Page line from body (may duplicate `page_url` column). */
  pageFromBody: string | null;
};

export type FeedbackReplyLocale = "en" | "de";

export type FeedbackReplyTemplateId =
  | "looking_into"
  | "shipped"
  | "not_planned";

const SUPPORT_REF_RE = /^Support reference:\s*(.+)$/i;
const PAGE_RE = /^Page:\s*(.+)$/i;

/**
 * Strip structured error-path header from feedback body for ops display.
 * Matches `buildErrorFeedbackSubmitBody` format.
 */
export function parseFeedbackBodyForOps(body: string): ParsedFeedbackBody {
  const raw = body.replace(/\r\n/g, "\n").trim();
  if (!raw) {
    return { userMessage: "", supportRequestId: null, pageFromBody: null };
  }

  const lines = raw.split("\n");
  let supportRequestId: string | null = null;
  let pageFromBody: string | null = null;
  let i = 0;

  while (i < lines.length) {
    const line = lines[i]?.trim() ?? "";
    if (line === "") {
      i += 1;
      if (supportRequestId !== null || pageFromBody !== null) {
        break;
      }
      continue;
    }
    const refMatch = SUPPORT_REF_RE.exec(line);
    if (refMatch) {
      supportRequestId = refMatch[1]?.trim() || null;
      i += 1;
      continue;
    }
    const pageMatch = PAGE_RE.exec(line);
    if (pageMatch) {
      pageFromBody = pageMatch[1]?.trim() || null;
      i += 1;
      continue;
    }
    break;
  }

  const userMessage = lines.slice(i).join("\n").trim();
  return { userMessage, supportRequestId, pageFromBody };
}

/** Prefer structured page column, then body-parsed page. */
export function resolveFeedbackPagePath(input: {
  pageUrl?: string | null;
  pageFromBody?: string | null;
}): string | null {
  const fromCol = input.pageUrl?.trim();
  if (fromCol) return fromCol;
  const fromBody = input.pageFromBody?.trim();
  if (fromBody) return fromBody;
  return null;
}

/**
 * Calm product-area label from a page path (for list column when topic is general).
 */
export function feedbackPageAreaLabel(
  pagePath: string | null | undefined,
): string | null {
  if (!pagePath?.trim()) return null;
  let path = pagePath.trim();
  try {
    if (path.startsWith("http://") || path.startsWith("https://")) {
      path = new URL(path).pathname;
    }
  } catch {
    // keep raw
  }
  const bare = path.split("?")[0]?.split("#")[0] ?? path;
  const lower = bare.toLowerCase();

  if (lower === "/" || lower === "/bridge" || lower.startsWith("/bridge/")) {
    return "Overview";
  }
  if (lower.startsWith("/budget")) return "Budget";
  if (lower.startsWith("/fleet")) return "Holdings";
  if (lower.startsWith("/log") || lower.startsWith("/logbook"))
    return "Activity";
  if (lower.startsWith("/import")) return "Import";
  if (lower.startsWith("/accounts") || lower.startsWith("/settings/accounts")) {
    return "Accounts";
  }
  if (lower.startsWith("/radar") || lower.includes("war-room")) return "Radar";
  if (lower.startsWith("/reports")) return "Reports";
  if (lower.startsWith("/help")) return "Help";
  if (lower.startsWith("/settings") || lower.startsWith("/profile")) {
    return "Settings";
  }
  if (lower.startsWith("/ops")) return "Ops";
  return null;
}

/** List cell: short path or area · path. */
export function formatFeedbackListPageCell(input: {
  pageUrl?: string | null;
  topicLabelWhenNoPage?: string | null;
}): string {
  const path = input.pageUrl?.trim() || null;
  if (path) {
    const area = feedbackPageAreaLabel(path);
    const short = path.length > 28 ? `${path.slice(0, 26)}…` : path;
    return area ? `${area} · ${short}` : short;
  }
  return input.topicLabelWhenNoPage?.trim() || "—";
}

export function buildFeedbackReplySubject(
  locale: FeedbackReplyLocale = "en",
): string {
  return locale === "de"
    ? "Re: Dein Westara-Feedback"
    : "Re: Your Westara feedback";
}

function quoteMessage(userMessage: string, emptyFallback: string): string {
  const note = userMessage.trim();
  if (!note) return `> ${emptyFallback}`;
  return note
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
}

function appendMetaFooter(
  parts: string[],
  input: { pageUrl?: string | null; supportRequestId?: string | null },
): void {
  const meta: string[] = [];
  const page = input.pageUrl?.trim();
  if (page) meta.push(`Page: ${page}`);
  const ref = input.supportRequestId?.trim();
  if (ref) meta.push(`Support reference: ${ref}`);
  if (meta.length > 0) {
    parts.push("", ...meta);
  }
}

/** Operator-editable message only — no quoted original, no page/ref footer. */
export function buildFeedbackReplyMessage(input: {
  locale?: FeedbackReplyLocale;
  template?: FeedbackReplyTemplateId;
}): string {
  const locale = input.locale ?? "en";
  const template = input.template ?? "looking_into";
  const parts: string[] = [];

  if (locale === "de") {
    parts.push("Guten Tag,", "");
    if (template === "looking_into") {
      parts.push(
        "vielen Dank für deine Nachricht — wir lesen jede Notiz.",
        "",
        "Wir schauen uns das an und melden uns, falls wir noch etwas brauchen.",
      );
    } else if (template === "shipped") {
      parts.push(
        "vielen Dank für den Hinweis.",
        "",
        "Das ist behoben und jetzt live. Bitte lade die Seite neu und prüfe, ob alles passt.",
      );
    } else {
      parts.push(
        "vielen Dank für deine Rückmeldung.",
        "",
        "Das ist derzeit nicht geplant. Wir haben deine Notiz intern dokumentiert und behalten Alternativen im Blick.",
      );
    }
    parts.push("", "Mit freundlichen Grüßen", "Westara Support");
    return parts.join("\n");
  }

  parts.push("Hi,", "");
  if (template === "looking_into") {
    parts.push(
      "Thank you for writing in — we read every note.",
      "",
      "We’re looking into this and will follow up if we need anything else.",
    );
  } else if (template === "shipped") {
    parts.push(
      "Thank you for the report.",
      "",
      "This is fixed / shipped. Please refresh and check whether it looks right on your side.",
    );
  } else {
    parts.push(
      "Thank you for the feedback.",
      "",
      "This isn’t planned right now. We’ve logged your note internally and will keep alternatives in mind.",
    );
  }
  parts.push("", "Best regards,", "Westara Support");
  return parts.join("\n");
}

export const FEEDBACK_REPLY_BODY_MAX = 8000;
export const FEEDBACK_REPLY_MAILTO_MAX_CHARS = 1800;
export const FEEDBACK_REPLY_COOLDOWN_MS = 2 * 60_000;

const SENT_STAMP_ISO_RE =
  /^Sent [A-Z]{2} · \S+ · (\d{4}-\d{2}-\d{2}T[0-9:.]+Z)(?: · [0-9a-f-]{36})?\s*$/i;

/** Quoted original + page/ref — attached at send time, not in the editor. */
export function buildFeedbackReplyAppendix(input: {
  userMessage: string;
  pageUrl?: string | null;
  supportRequestId?: string | null;
  locale?: FeedbackReplyLocale;
}): string {
  const locale = input.locale ?? "en";
  const quoted = quoteMessage(
    input.userMessage,
    locale === "de" ? "(kein Nachrichtentext)" : "(no message text)",
  );
  const parts: string[] = [
    locale === "de"
      ? "Deine Notiz (zur Einordnung):"
      : "Your note (for reference):",
    quoted,
  ];
  appendMetaFooter(parts, input);
  return parts.join("\n").trim();
}

export function assembleFeedbackReplyBody(
  message: string,
  appendix: string,
): string {
  const msg = message.trim();
  const app = appendix.trim();
  if (!app) return msg;
  if (msg.includes(app)) return msg;
  return `${msg}\n\n${app}`;
}

export function buildFeedbackReplyBody(input: {
  userMessage: string;
  pageUrl?: string | null;
  supportRequestId?: string | null;
  locale?: FeedbackReplyLocale;
  template?: FeedbackReplyTemplateId;
}): string {
  return assembleFeedbackReplyBody(
    buildFeedbackReplyMessage(input),
    buildFeedbackReplyAppendix(input),
  );
}

/**
 * Returns a mailto: URL or null when email is missing/invalid.
 */
export function buildFeedbackReplyMailto(input: {
  userEmail: string | null | undefined;
  userMessage: string;
  pageUrl?: string | null;
  supportRequestId?: string | null;
  locale?: FeedbackReplyLocale;
  template?: FeedbackReplyTemplateId;
  /** Operator-edited message; stock template when omitted. */
  message?: string;
}): string | null {
  const email = input.userEmail?.trim() ?? "";
  if (!email?.includes("@")) return null;

  const locale = input.locale ?? "en";
  const subject = buildFeedbackReplySubject(locale);
  const body = assembleFeedbackReplyBody(
    input.message?.trim() || buildFeedbackReplyMessage(input),
    buildFeedbackReplyAppendix({
      userMessage: input.userMessage,
      pageUrl: input.pageUrl,
      supportRequestId: input.supportRequestId,
      locale,
    }),
  );

  const hrefFor = (text: string): string => {
    const params = new URLSearchParams();
    params.set("subject", subject);
    params.set("body", text);
    const qs = params.toString().replace(/\+/g, "%20");
    return `mailto:${email}?${qs}`;
  };

  const fullHref = hrefFor(body);
  if (fullHref.length <= FEEDBACK_REPLY_MAILTO_MAX_CHARS) return fullHref;

  const messageOnly = assembleFeedbackReplyBody(
    input.message?.trim() || buildFeedbackReplyMessage(input),
    "",
  );
  const shortHref = hrefFor(messageOnly);
  return shortHref.length <= FEEDBACK_REPLY_MAILTO_MAX_CHARS ? shortHref : null;
}

/** Stamp appended to the internal note after a successful Resend send. */
export function buildFeedbackReplySentNoteLine(input: {
  locale: FeedbackReplyLocale;
  template: FeedbackReplyTemplateId;
  now?: Date;
  actorUserId?: string;
}): string {
  const iso = (input.now ?? new Date()).toISOString();
  const base = `Sent ${input.locale.toUpperCase()} · ${input.template} · ${iso}`;
  return input.actorUserId ? `${base} · ${input.actorUserId}` : base;
}

export function latestFeedbackReplySentAt(
  note: string | null | undefined,
): Date | null {
  let latest: Date | null = null;
  for (const line of (note ?? "").split("\n")) {
    const match = SENT_STAMP_ISO_RE.exec(line.trim());
    if (!match?.[1]) continue;
    const parsed = Date.parse(match[1]);
    if (Number.isNaN(parsed)) continue;
    if (!latest || parsed > latest.getTime()) latest = new Date(parsed);
  }
  return latest;
}

export function feedbackReplyIsInCooldown(
  note: string | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  const at = latestFeedbackReplySentAt(note);
  if (!at) return false;
  return nowMs - at.getTime() < FEEDBACK_REPLY_COOLDOWN_MS;
}

/** Server stamp or this-tab send — both expire after the cooldown. */
export function feedbackReplySendBlocked(input: {
  note: string | null | undefined;
  localSentAtMs: number | null;
  nowMs?: number;
}): boolean {
  const nowMs = input.nowMs ?? Date.now();
  if (feedbackReplyIsInCooldown(input.note, nowMs)) return true;
  if (input.localSentAtMs == null) return false;
  return nowMs - input.localSentAtMs < FEEDBACK_REPLY_COOLDOWN_MS;
}

function flushPlaintextEmailBuffer(
  buffer: { kind: "quote" | "text"; lines: string[] } | null,
): string | null {
  if (!buffer) return null;
  const lines = buffer.lines;
  if (lines.every((line) => line.trim() === "")) return null;
  if (buffer.kind === "quote") {
    const inner = lines
      .map((line) => escapeEmailHtml(line.replace(/^>\s?/, "")))
      .join("<br />");
    return `<blockquote style="margin:0 0 16px 0;padding:12px 14px;border-left:3px solid ${WESTARA_EMAIL_LAYOUT.hairline};background:${WESTARA_EMAIL_LAYOUT.canvas};color:${WESTARA_EMAIL_LAYOUT.muted};font-family:${WESTARA_EMAIL_LAYOUT.fontFamily};font-size:14px;line-height:1.55;">${inner}</blockquote>`;
  }
  const inner = lines.map((line) => escapeEmailHtml(line)).join("<br />");
  return `<p style="${WESTARA_EMAIL_STYLE.body}">${inner}</p>`;
}

function plaintextEmailToHtmlBlocks(bodyText: string): string[] {
  const lines = bodyText.replace(/\r\n/g, "\n").trim().split("\n");
  const blocks: string[] = [];
  let buffer: { kind: "quote" | "text"; lines: string[] } | null = null;

  const flush = () => {
    const html = flushPlaintextEmailBuffer(buffer);
    if (html) blocks.push(html);
    buffer = null;
  };

  for (const line of lines) {
    if (line.trim() === "") {
      flush();
      continue;
    }
    const kind = line.startsWith(">") ? "quote" : "text";
    if (!buffer) {
      buffer = { kind, lines: [line] };
      continue;
    }
    if (buffer.kind !== kind) {
      flush();
      buffer = { kind, lines: [line] };
      continue;
    }
    buffer.lines.push(line);
  }
  flush();
  return blocks;
}

/**
 * Branded HTML for an operator-edited plaintext reply.
 * Escapes all body text. Lockup from `assetOrigin` `/brand/*`.
 */
export function buildFeedbackReplyEmailHtml(input: {
  assetOrigin: string;
  bodyText: string;
  legalFooterHtml?: string;
}): string {
  const blocks = plaintextEmailToHtmlBlocks(input.bodyText);
  return buildWestaraEmailDocumentHtml({
    assetOrigin: input.assetOrigin,
    align: "left",
    legalFooterHtml: input.legalFooterHtml,
    bodyHtml: blocks.join("\n  "),
  });
}

/** Short list preview: user message only (not support-ref header). */
export function feedbackOpsListPreview(body: string, max = 120): string {
  const { userMessage } = parseFeedbackBodyForOps(body);
  const source = userMessage || body;
  return feedbackBodyPreview(source, max);
}

const OPEN_QUEUE_STATUSES: readonly OpsFeedbackStatus[] = ["new", "triaged"];

/**
 * Next open item after `currentId` (wraps). Prefer new, then triaged.
 * Returns null when none remain (or only the current terminal row).
 */
export function pickNextOpenFeedbackId(
  entries: readonly { id: string; status: OpsFeedbackStatus }[],
  currentId: string,
): string | null {
  if (entries.length === 0) return null;

  const open = entries.filter((e) =>
    (OPEN_QUEUE_STATUSES as readonly string[]).includes(e.status),
  );
  if (open.length === 0) return null;

  const withoutCurrent = open.filter((e) => e.id !== currentId);
  if (withoutCurrent.length === 0) return null;

  const idx = entries.findIndex((e) => e.id === currentId);
  if (idx < 0) {
    return withoutCurrent[0]?.id ?? null;
  }

  for (let step = 1; step <= entries.length; step += 1) {
    const candidate = entries[(idx + step) % entries.length];
    if (
      candidate &&
      candidate.id !== currentId &&
      (OPEN_QUEUE_STATUSES as readonly string[]).includes(candidate.status)
    ) {
      return candidate.id;
    }
  }
  return withoutCurrent[0]?.id ?? null;
}

export function isTerminalFeedbackStatusForQueue(
  status: OpsFeedbackStatus,
): boolean {
  return status === "resolved" || status === "wont_fix";
}

export const FEEDBACK_REPLY_TEMPLATE_LABELS: Record<
  FeedbackReplyTemplateId,
  { en: string; de: string }
> = {
  looking_into: { en: "Looking into it", de: "Wir schauen nach" },
  shipped: { en: "Fixed / shipped", de: "Behoben / live" },
  not_planned: { en: "Not planned", de: "Nicht geplant" },
};

/** Soft claim stamp for internal notes (multi-operator collision light guard). */
export function buildFeedbackClaimNoteLine(input: {
  operatorLabel?: string | null;
  now?: Date;
}): string {
  const when = formatOpsWhenCompact((input.now ?? new Date()).toISOString());
  const who = input.operatorLabel?.trim();
  return who ? `Claimed ${when} · ${who}` : `Claimed ${when}`;
}

const SENT_STAMP_LINE_RE = /^Sent [A-Z]{2} · /;
const MARKED_ANSWERED_LINE_RE = /^Marked answered · /;

/** Copy Sent stamps from the server note into a dirty local draft. */
export function mergeIncomingReplyStamps(
  draft: string,
  serverNote: string | null | undefined,
): string {
  const lines = (serverNote ?? "").split("\n");
  let next = draft;
  for (const line of lines) {
    const trimmed = line.trim();
    if (
      SENT_STAMP_LINE_RE.test(trimmed) ||
      MARKED_ANSWERED_LINE_RE.test(trimmed)
    ) {
      next = mergeFeedbackInternalNote(next, trimmed);
    }
  }
  return next;
}

export function mergeFeedbackInternalNote(
  existing: string | null | undefined,
  addition: string,
): string {
  const base = existing?.trim() ?? "";
  const add = addition.trim();
  if (!add) return base;
  if (!base) return add;
  if (base.includes(add)) return base;
  return `${base}\n${add}`;
}

/** Drop one exact note line (used to undo a reply claim if Resend fails). */
export function removeExactNoteLine(
  note: string | null | undefined,
  line: string,
): string {
  const target = line.trim();
  if (!target) return (note ?? "").trim();
  return (note ?? "")
    .split("\n")
    .filter((row) => row.trim() !== target)
    .join("\n")
    .trim();
}

/** True when an internal note already has a claim stamp. */
export function feedbackNoteHasClaim(note: string | null | undefined): boolean {
  return /^\s*Claimed\b/m.test(note ?? "") || /\nClaimed\b/.test(note ?? "");
}
