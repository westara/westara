import {
  buildWestaraEmailDocumentHtml,
  escapeEmailAttr,
  escapeEmailHtml,
  WESTARA_EMAIL_LAYOUT,
  WESTARA_EMAIL_STYLE,
} from "@captain/brand-shared";

import { feedbackPrioritySubject } from "@/lib/ops/feedback-inbox-shared";
import {
  feedbackAlertBodyPreview,
  feedbackAlertPageLabel,
  feedbackAlertTopicLabel,
  feedbackOpsDeepLink,
} from "@/lib/ops/feedback-staff-alerts-shared";

export type FeedbackStaffAlertEmailInput = {
  assetOrigin: string;
  topic: string;
  sentiment: string;
  body: string;
  pageUrl: string | null;
  hasScreenshot: boolean;
  feedbackId: string;
  legalFooterHtml?: string;
  replyRequested?: boolean;
};

export type FeedbackStaffAlertEmail = {
  subject: string;
  html: string;
  text: string;
};

export function buildFeedbackStaffAlertEmail(
  input: FeedbackStaffAlertEmailInput,
): FeedbackStaffAlertEmail | null {
  const opsUrl = feedbackOpsDeepLink(input.assetOrigin, input.feedbackId);
  if (!opsUrl) return null;

  const topicLabel = feedbackAlertTopicLabel(input.topic);
  const sentiment = input.sentiment.replace(/\s+/g, " ").trim() || "—";
  const preview = feedbackAlertBodyPreview(input.body);
  const pageLabel = feedbackAlertPageLabel(input.pageUrl);
  const replyRequested = input.replyRequested === true;
  const subject = feedbackPrioritySubject(
    `New feedback · ${topicLabel} · ${sentiment}`,
    replyRequested,
  );
  const priorityLine = replyRequested
    ? "Priority — a reply was requested."
    : null;

  const textLines = [
    subject,
    ...(priorityLine ? ["", priorityLine] : []),
    "",
    preview,
    ...(pageLabel ? ["", `Page: ${pageLabel}`] : []),
    ...(input.hasScreenshot ? ["", "Includes a screenshot."] : []),
    "",
    `Open in ops: ${opsUrl}`,
  ];

  const pageHtml = pageLabel
    ? `<p style="${WESTARA_EMAIL_STYLE.whisper}">Page: ${escapeEmailHtml(pageLabel)}</p>`
    : "";
  const shotHtml = input.hasScreenshot
    ? `<p style="${WESTARA_EMAIL_STYLE.whisper}">Includes a screenshot. Open ops to view it.</p>`
    : "";
  const priorityHtml = priorityLine
    ? `<p style="${WESTARA_EMAIL_STYLE.body}">${escapeEmailHtml(priorityLine)}</p>`
    : "";

  const html = buildWestaraEmailDocumentHtml({
    assetOrigin: input.assetOrigin,
    align: "left",
    preheader: replyRequested
      ? `Priority · ${topicLabel} · ${sentiment}`
      : `${topicLabel} · ${sentiment}`,
    legalFooterHtml: input.legalFooterHtml,
    bodyHtml: `
<p style="${WESTARA_EMAIL_STYLE.headline}">${escapeEmailHtml(subject)}</p>
${priorityHtml}
<p style="${WESTARA_EMAIL_STYLE.body}">${escapeEmailHtml(preview)}</p>
${pageHtml}
${shotHtml}
<p style="${WESTARA_EMAIL_STYLE.body}"><a href="${escapeEmailAttr(opsUrl)}" style="color:${WESTARA_EMAIL_LAYOUT.navy};font-weight:600;">Open in ops</a></p>`,
  });

  return { subject, html, text: textLines.join("\n") };
}
