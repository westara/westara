/**
 * Infer feedback topic from page path + free text when the captain UI
 * no longer asks for a topic (still stored for ops filters).
 */

import {
  FEEDBACK_TOPIC_IDS,
  type FeedbackTopicId,
} from "@/lib/captain/feedback/feedback-shared";

function isTopicId(value: string): value is FeedbackTopicId {
  for (const id of FEEDBACK_TOPIC_IDS) {
    if (id === value) return true;
  }
  return false;
}

function pathnameFromPageUrl(pageUrl: string): string {
  let path = pageUrl.trim();
  try {
    if (path.startsWith("http://") || path.startsWith("https://")) {
      path = new URL(path).pathname;
    }
  } catch {
    // keep raw
  }
  return (path.split("?")[0]?.split("#")[0] ?? path).toLowerCase();
}

/** Map product routes → topic (aligned with ops page-area labels). */
export function inferFeedbackTopicFromPage(
  pageUrl: string | null | undefined,
): FeedbackTopicId | null {
  if (!pageUrl?.trim()) return null;
  const lower = pathnameFromPageUrl(pageUrl);

  if (lower.startsWith("/budget")) return "budget";
  if (lower.startsWith("/fleet")) return "fleet";
  if (lower.startsWith("/import")) return "import";
  if (lower.startsWith("/log") || lower.startsWith("/logbook")) return "import";
  if (lower.startsWith("/radar") || lower.includes("war-room")) return "ai";
  if (lower.includes("intelligence") || lower.includes("/ai")) return "ai";
  if (lower.startsWith("/reports")) return "fleet";
  if (lower.startsWith("/accounts")) return "fleet";
  if (lower.startsWith("/bridge")) return "general";
  if (lower.startsWith("/help")) return "ux";
  if (lower.startsWith("/settings") || lower.startsWith("/profile")) {
    return "ux";
  }
  return null;
}

/**
 * Light keyword boost from user message (EN/DE).
 * Prefer page inference when both exist; keywords only when page is weak.
 */
export function inferFeedbackTopicFromBody(
  body: string | null | undefined,
): FeedbackTopicId | null {
  const text = body?.trim().toLowerCase() ?? "";
  if (!text) return null;

  const cleaned = text
    .replace(/^support reference:.*$/gim, "")
    .replace(/^page:.*$/gim, "")
    .trim();

  // Severity first
  if (
    /\b(bug|crash|error|broken|fail(ed|ure)?|kaputt|fehler|stürzt|absturz)\b/.test(
      cleaned,
    )
  ) {
    return "bug";
  }
  // Product areas before generic UX (e.g. "import is confusing" → import)
  if (/\b(budget|actuals|spending|ausgabe|einnahme)\b/.test(cleaned)) {
    return "budget";
  }
  if (
    /\b(fleet|holding|position|portfolio|depot|aktie|equity)\b/.test(cleaned)
  ) {
    return "fleet";
  }
  if (/\b(import|csv|logbook|transaktion|activity)\b/.test(cleaned)) {
    return "import";
  }
  if (/\b(ai|grok|insight|war room|intelligence)\b/.test(cleaned)) {
    return "ai";
  }
  if (
    /\b(feature|wish|request|wunsch|vorschlag|missing|fehlt|would be nice)\b/.test(
      cleaned,
    )
  ) {
    return "feature";
  }
  if (
    /\b(ux|usability|confus|hard to|unübersichtlich|bedienung)\b/.test(cleaned)
  ) {
    return "ux";
  }
  return null;
}

/**
 * Resolve topic for persistence.
 * - Keep explicit non-general topics (e.g. bug from error toast).
 * - Prefer page path, then body keywords, else general.
 */
export function resolveFeedbackTopicForSubmit(input: {
  explicitTopic?: string | null;
  pageUrl?: string | null;
  body?: string | null;
}): FeedbackTopicId {
  const explicit = input.explicitTopic?.trim() ?? "";
  if (explicit && explicit !== "general" && isTopicId(explicit)) {
    return explicit;
  }

  const fromPage = inferFeedbackTopicFromPage(input.pageUrl);
  if (fromPage && fromPage !== "general") {
    return fromPage;
  }

  const fromBody = inferFeedbackTopicFromBody(input.body);
  if (fromBody) {
    return fromBody;
  }

  if (fromPage) return fromPage;
  return "general";
}
