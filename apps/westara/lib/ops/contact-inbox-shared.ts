import { z } from "zod";

import {
  CONTACT_PLANS,
  CONTACT_TOPICS,
  CONTACT_WHERE,
  type ContactLocale,
  type ContactPlan,
  type ContactTopic,
  type ContactWhere,
  contactMessagePreview,
} from "@/lib/captain/contact/contact-inquiry-shared";
import {
  OPS_FEEDBACK_STATUSES,
  type OpsFeedbackStatus,
  resolveFeedbackResolvedFields,
} from "@/lib/ops/feedback-inbox-shared";

export const CONTACT_INQUIRY_STATUSES = OPS_FEEDBACK_STATUSES;
export type ContactInquiryStatus = OpsFeedbackStatus;

export const CONTACT_TOPIC_LABELS: Record<ContactTopic, string> = {
  question: "Question",
  bug: "Bug",
  billing: "Billing",
  privacy: "Privacy",
};

export const CONTACT_WHERE_LABELS: Record<ContactWhere, string> = {
  signup: "Sign-up",
  import: "Import",
  bank: "Bank connect",
  overview: "Morning overview",
};

export const CONTACT_PLAN_LABELS: Record<ContactPlan, string> = {
  free: "Free",
  solo: "Solo",
  family: "Family",
  unknown: "Not sure",
};

export type ContactReplyRecord = {
  sentAt: string;
  actorUserId: string;
  body: string;
};

export type ContactInquiryListItem = {
  id: string;
  createdAt: string;
  name: string;
  email: string;
  topic: ContactTopic;
  status: ContactInquiryStatus;
  locale: ContactLocale;
  messagePreview: string;
  hasScreenshot: boolean;
};

export type ContactInquiryDetail = ContactInquiryListItem & {
  where: ContactWhere | null;
  plan: ContactPlan | null;
  message: string;
  screenshotDataUrl: string | null;
  internalNote: string | null;
  resolvedAt: string | null;
  resolvedByEmail: string | null;
  confirmationSentAt: string | null;
  replies: ContactReplyRecord[];
};

export function isContactTopic(value: string): value is ContactTopic {
  return (CONTACT_TOPICS as readonly string[]).includes(value);
}

export function isContactWhere(value: string): value is ContactWhere {
  return (CONTACT_WHERE as readonly string[]).includes(value);
}

export function isContactPlan(value: string): value is ContactPlan {
  return (CONTACT_PLANS as readonly string[]).includes(value);
}

export function isContactLocale(value: string): value is ContactLocale {
  return value === "de" || value === "en" || value === "ru";
}

export function isContactStatus(value: string): value is ContactInquiryStatus {
  return (CONTACT_INQUIRY_STATUSES as readonly string[]).includes(value);
}

export function parseContactReplies(raw: unknown): ContactReplyRecord[] {
  if (!Array.isArray(raw)) return [];
  const out: ContactReplyRecord[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    if (
      typeof row.sentAt !== "string" ||
      typeof row.actorUserId !== "string" ||
      typeof row.body !== "string"
    ) {
      continue;
    }
    out.push({
      sentAt: row.sentAt,
      actorUserId: row.actorUserId,
      body: row.body,
    });
  }
  return out;
}

export function appendContactReply(
  existing: ContactReplyRecord[],
  next: ContactReplyRecord,
): ContactReplyRecord[] {
  return [...existing, next].slice(-30);
}

export function contactListPreview(message: string): string {
  return contactMessagePreview(message, 160);
}

export const contactInquiryPatchSchema = z
  .object({
    status: z.enum(CONTACT_INQUIRY_STATUSES).optional(),
    internalNote: z.string().max(5000).nullable().optional(),
  })
  .refine((value) => value.status != null || value.internalNote !== undefined, {
    message: "Nothing to update",
  });

export const contactInquiryReplySchema = z.object({
  body: z.string().trim().min(1).max(5000),
});

export function contactResolvedFields(input: {
  nextStatus: ContactInquiryStatus;
  actorUserId: string;
  now?: Date;
}): { resolvedAt: Date | null; resolvedBy: string | null } {
  return resolveFeedbackResolvedFields(input);
}
