import { z } from "zod";

import type { FeedbackTopicId } from "@/lib/captain/feedback/feedback-shared";
import {
  feedbackBodyPreview,
  OPS_FEEDBACK_TOPIC_LABELS,
} from "@/lib/ops/feedback-inbox-shared";

export const FEEDBACK_ALERT_CONFIRM_TTL_MS = 24 * 60 * 60 * 1000;

export const FEEDBACK_ALERT_CHANNELS = ["email", "whatsapp"] as const;

export type FeedbackAlertChannel = (typeof FEEDBACK_ALERT_CHANNELS)[number];

export type FeedbackAlertWhatsappState =
  | "off"
  | "pending"
  | "confirmed"
  | "expired";

/** Stored preference. Null strings mean the column is empty. */
export type StoredFeedbackAlertPref = {
  emailEnabled: boolean;
  whatsappE164: string | null;
  whatsappPendingE164: string | null;
  whatsappConfirmExpiresAt: string | null;
};

export type FeedbackAlertPrefPatch = {
  emailEnabled: boolean;
  whatsappEnabled: boolean;
  /** Normalized E.164 when WhatsApp is on. */
  whatsappE164: string | null;
  resendConfirmation: boolean;
};

export type PlannedFeedbackAlertPref = {
  emailEnabled: boolean;
  whatsappE164: string | null;
  whatsappPendingE164: string | null;
  /** ISO time when a new confirmation was issued. */
  whatsappConfirmExpiresAt: string | null;
  issueConfirmToken: boolean;
};

export type FeedbackAlertPrefView = {
  emailEnabled: boolean;
  loginEmail: string;
  emailAvailable: boolean;
  whatsappAvailable: boolean;
  whatsappState: FeedbackAlertWhatsappState;
  /** Confirmed number, or the number waiting for confirmation. */
  whatsappE164: string | null;
};

const E164_PATTERN = /^\+[1-9]\d{7,14}$/;
const CONFIRM_TOKEN_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;

export function normalizeWhatsAppE164(raw: string): string | null {
  const compact = raw.trim().replace(/[\s().-]/g, "");
  const withPlus = compact.startsWith("00") ? `+${compact.slice(2)}` : compact;
  if (!E164_PATTERN.test(withPlus)) return null;
  return withPlus;
}

/** Digits Meta expects in the `to` field. */
export function whatsAppRecipientDigits(e164: string): string | null {
  const normalized = normalizeWhatsAppE164(e164);
  if (!normalized) return null;
  return normalized.slice(1);
}

export function maskWhatsAppE164(e164: string): string {
  const digits = e164.replace(/\D/g, "");
  if (digits.length < 8) return "••••";
  return `+${digits.slice(0, 2)} ···· ${digits.slice(-4)}`;
}

export function isFeedbackAlertConfirmToken(value: string): boolean {
  return CONFIRM_TOKEN_PATTERN.test(value);
}

/** Keep a login redirect on the inbox so a WhatsApp confirm link survives sign-in. */
export function feedbackAlertConfirmCallbackPath(token: string): string {
  if (!isFeedbackAlertConfirmToken(token)) return "/ops/feedback";
  return `/ops/feedback?wa=${encodeURIComponent(token)}`;
}

export function feedbackOpsDeepLink(
  origin: string,
  feedbackId: string,
): string | null {
  if (
    !isFeedbackAlertConfirmToken(feedbackId) &&
    !/^[0-9a-f-]{36}$/i.test(feedbackId)
  ) {
    return null;
  }
  let base: URL;
  try {
    base = new URL(origin);
  } catch {
    return null;
  }
  if (base.protocol !== "https:" && base.protocol !== "http:") return null;
  const path = `${base.origin}/ops/feedback`;
  const url = new URL(path);
  url.searchParams.set("id", feedbackId);
  return url.toString();
}

/** WhatsApp template slot — prefix when the sender asked for a reply. */
export function feedbackAlertTopicParameter(
  topic: string,
  replyRequested: boolean | null | undefined,
): string {
  const label = feedbackAlertTopicLabel(topic);
  return replyRequested === true ? `Priority · ${label}` : label;
}

export function feedbackAlertTopicLabel(topic: string): string {
  if (Object.hasOwn(OPS_FEEDBACK_TOPIC_LABELS, topic)) {
    return OPS_FEEDBACK_TOPIC_LABELS[topic as FeedbackTopicId];
  }
  const cleaned = topic.replace(/\s+/g, " ").trim().slice(0, 80);
  return cleaned || "General";
}

export function feedbackAlertBodyPreview(body: string): string {
  return feedbackBodyPreview(body.replace(/\s+/g, " ").trim(), 200);
}

/** Captain page path only. Drops schemes other than http(s). */
export function feedbackAlertPageLabel(pageUrl: string | null): string | null {
  if (!pageUrl) return null;
  const trimmed = pageUrl.trim();
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed.slice(0, 200);
  }
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return `${url.pathname}${url.search}`.slice(0, 200);
  } catch {
    return null;
  }
}

export function feedbackAlertWhatsappState(
  pref: StoredFeedbackAlertPref,
  nowMs: number,
): FeedbackAlertWhatsappState {
  if (pref.whatsappE164) return "confirmed";
  if (!pref.whatsappPendingE164) return "off";
  const expires = pref.whatsappConfirmExpiresAt
    ? Date.parse(pref.whatsappConfirmExpiresAt)
    : Number.NaN;
  if (Number.isFinite(expires) && expires > nowMs) return "pending";
  return "expired";
}

export function planFeedbackAlertPrefUpdate(
  current: StoredFeedbackAlertPref,
  patch: FeedbackAlertPrefPatch,
  nowMs: number,
): PlannedFeedbackAlertPref {
  if (!patch.whatsappEnabled || !patch.whatsappE164) {
    return {
      emailEnabled: patch.emailEnabled,
      whatsappE164: null,
      whatsappPendingE164: null,
      whatsappConfirmExpiresAt: null,
      issueConfirmToken: false,
    };
  }

  const e164 = patch.whatsappE164;
  if (current.whatsappE164 === e164) {
    return {
      emailEnabled: patch.emailEnabled,
      whatsappE164: e164,
      whatsappPendingE164: null,
      whatsappConfirmExpiresAt: null,
      issueConfirmToken: false,
    };
  }

  const pendingExpires = current.whatsappConfirmExpiresAt
    ? Date.parse(current.whatsappConfirmExpiresAt)
    : Number.NaN;
  const pendingLive =
    current.whatsappPendingE164 === e164 &&
    Number.isFinite(pendingExpires) &&
    pendingExpires > nowMs;

  if (pendingLive && !patch.resendConfirmation) {
    return {
      emailEnabled: patch.emailEnabled,
      whatsappE164: null,
      whatsappPendingE164: e164,
      whatsappConfirmExpiresAt: current.whatsappConfirmExpiresAt,
      issueConfirmToken: false,
    };
  }

  return {
    emailEnabled: patch.emailEnabled,
    whatsappE164: null,
    whatsappPendingE164: e164,
    whatsappConfirmExpiresAt: new Date(
      nowMs + FEEDBACK_ALERT_CONFIRM_TTL_MS,
    ).toISOString(),
    issueConfirmToken: true,
  };
}

export function feedbackAlertPrefView(input: {
  loginEmail: string;
  emailAvailable: boolean;
  whatsappAvailable: boolean;
  pref: StoredFeedbackAlertPref;
  nowMs: number;
}): FeedbackAlertPrefView {
  const state = feedbackAlertWhatsappState(input.pref, input.nowMs);
  return {
    emailEnabled: input.pref.emailEnabled,
    loginEmail: input.loginEmail,
    emailAvailable: input.emailAvailable,
    whatsappAvailable: input.whatsappAvailable,
    whatsappState: state,
    whatsappE164:
      input.pref.whatsappE164 ?? input.pref.whatsappPendingE164 ?? null,
  };
}

export const feedbackAlertPrefPatchSchema = z
  .object({
    emailEnabled: z.boolean(),
    whatsappEnabled: z.boolean(),
    whatsappE164: z.string().trim().max(24).optional().default(""),
    resendConfirmation: z.boolean().optional().default(false),
  })
  .superRefine((value, ctx) => {
    if (!value.whatsappEnabled) return;
    if (!normalizeWhatsAppE164(value.whatsappE164)) {
      ctx.addIssue({
        code: "custom",
        path: ["whatsappE164"],
        message: "Enter a mobile number with country code, like +49…",
      });
    }
  });

export const feedbackAlertConfirmSchema = z.object({
  token: z.string().trim().min(8).max(128),
});
