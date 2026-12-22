import {
  feedbackBodyPreview,
  feedbackPrioritySubject,
  opsFeedbackPriority,
} from "@/lib/ops/feedback-inbox-shared";

export type FeedbackWebhookInput = {
  feedbackId: string;
  topic: string;
  sentiment: string;
  pageUrl: string | null;
  userEmail: string | null;
  userId: string;
  body: string;
  hasScreenshot: boolean;
  occurredAt: string;
  replyRequested?: boolean;
};

export function buildFeedbackWebhookPayload(input: FeedbackWebhookInput): {
  source: "westara";
  kind: "user_feedback";
  title: string;
  priority: "high" | "normal";
  feedbackId: string;
  topic: string;
  sentiment: string;
  pageUrl: string | null;
  userEmail: string | null;
  userId: string;
  bodyPreview: string;
  hasScreenshot: boolean;
  occurredAt: string;
} {
  const replyRequested = input.replyRequested === true;
  return {
    source: "westara",
    kind: "user_feedback",
    title: feedbackPrioritySubject(
      `User feedback · ${input.topic}`,
      replyRequested,
    ),
    priority: opsFeedbackPriority(replyRequested),
    feedbackId: input.feedbackId,
    topic: input.topic,
    sentiment: input.sentiment,
    pageUrl: input.pageUrl,
    userEmail: input.userEmail,
    userId: input.userId,
    bodyPreview: feedbackBodyPreview(input.body, 200),
    hasScreenshot: input.hasScreenshot,
    occurredAt: input.occurredAt,
  };
}
