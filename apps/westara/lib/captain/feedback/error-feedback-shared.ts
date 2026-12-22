/**
 * Prefill helpers when opening feedback from a failed API request.
 * No DB/schema change — support reference is embedded in the submitted body.
 */

import { sanitizeFeedbackPagePath } from "@/lib/captain/feedback/feedback-page-path-shared";

export type ErrorFeedbackDraft = {
  /** Correlation id from toast / API (optional). */
  requestId?: string | null;
  /** Path or URL (defaults to pathname in UI). */
  pageUrl?: string | null;
  /** Prefer bug topic for error reports. */
  topic?: "bug" | "general";
  /** Optional user-facing note already typed (rare). */
  body?: string | null;
};

/** Build body text that ops can scan for requestId without a new column. */
export function buildErrorFeedbackSubmitBody(input: {
  userBody: string;
  requestId?: string | null;
  pageUrl?: string | null;
}): string {
  const user = input.userBody.trim();
  const lines: string[] = [];
  const id = input.requestId?.trim();
  if (id) {
    lines.push(`Support reference: ${id}`);
  }
  const page = sanitizeFeedbackPagePath(input.pageUrl);
  if (page) {
    lines.push(`Page: ${page}`);
  }
  if (lines.length === 0) return user;
  if (!user) return lines.join("\n");
  return `${lines.join("\n")}\n\n${user}`;
}

export function shouldOfferErrorFeedbackAction(input: {
  isServerError: boolean;
  requestId: string | null | undefined;
}): boolean {
  return Boolean(input.isServerError && input.requestId?.trim());
}
