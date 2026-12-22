/** Feedback workspace (`/ops/feedback`). Default = captain inbox. */

export const OPS_FEEDBACK_PAGE_TABS = ["inbox", "votes"] as const;

export type OpsFeedbackPageTab = (typeof OPS_FEEDBACK_PAGE_TABS)[number];

export const OPS_FEEDBACK_SOURCES = ["captains", "website"] as const;

export type OpsFeedbackSource = (typeof OPS_FEEDBACK_SOURCES)[number];

export function parseOpsFeedbackPageTab(
  raw: string | null | undefined,
): OpsFeedbackPageTab {
  if (
    raw === "votes" ||
    raw === "help" ||
    raw === "guides" ||
    raw === "useful" ||
    raw === "ai" ||
    raw === "thumbs"
  ) {
    return "votes";
  }
  return "inbox";
}

/** Captains is the default and is omitted from the URL. */
export function parseOpsFeedbackSource(
  raw: string | null | undefined,
): OpsFeedbackSource {
  if (raw === "website" || raw === "contact" || raw === "web") return "website";
  return "captains";
}

export function opsFeedbackHref(tab: OpsFeedbackPageTab = "inbox"): string {
  if (tab === "inbox") return "/ops/feedback";
  return `/ops/feedback?tab=${tab}`;
}

export function opsFeedbackInboxHref(
  source: OpsFeedbackSource = "captains",
): string {
  if (source === "website") return "/ops/feedback?source=website";
  return "/ops/feedback";
}
