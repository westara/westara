/**
 * Public contact-form contract. Pure — no DB, no mail.
 * Topic and where ids match the Phase 2 contact form.
 */

import { z } from "zod";

import {
  estimateBase64ByteLength,
  isAllowedFeedbackImageMime,
  stripDataUrlToBase64,
} from "@/lib/captain/feedback/feedback-image-shared";
import { encodeFeedbackScreenshotStorage } from "@/lib/captain/feedback/feedback-screenshot-codec-shared";
import { FEEDBACK_SCREENSHOT_BASE64_MAX } from "@/lib/captain/feedback/feedback-shared";

export const CONTACT_TOPICS = [
  "question",
  "bug",
  "billing",
  "privacy",
] as const;
export type ContactTopic = (typeof CONTACT_TOPICS)[number];

export const CONTACT_WHERE = ["signup", "import", "bank", "overview"] as const;
export type ContactWhere = (typeof CONTACT_WHERE)[number];

export const CONTACT_PLANS = ["free", "solo", "family", "unknown"] as const;
export type ContactPlan = (typeof CONTACT_PLANS)[number];

export const CONTACT_LOCALES = ["de", "en", "ru"] as const;
export type ContactLocale = (typeof CONTACT_LOCALES)[number];

/** Existing rows in the last hour at or above these counts are rejected. */
export const CONTACT_INTAKE_LIMITS = {
  emailPerHour: 5,
  ipPerHour: 8,
  globalPerHour: 40,
  dedupeMs: 15 * 60_000,
} as const;

const emptyToNull = (value: unknown) => {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
};

export const contactInquirySubmitSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .refine((value) => {
        for (let index = 0; index < value.length; index += 1) {
          const code = value.charCodeAt(index);
          if (code < 32 || code === 127) return false;
        }
        return true;
      }, "Invalid name"),
    email: z.string().trim().email().max(320),
    topic: z.enum(CONTACT_TOPICS),
    where: z.preprocess(
      emptyToNull,
      z.enum(CONTACT_WHERE).nullable().optional(),
    ),
    plan: z.preprocess(
      emptyToNull,
      z.enum(CONTACT_PLANS).nullable().optional(),
    ),
    message: z.string().trim().min(1).max(8000),
    screenshot: z.preprocess(
      emptyToNull,
      z.string().max(4_200_000).nullable().optional(),
    ),
    website: z.string().max(500).optional().nullable(),
    locale: z.string().max(16).optional().nullable(),
  })
  .superRefine((value, ctx) => {
    if (value.topic === "bug" && !value.where) {
      ctx.addIssue({
        code: "custom",
        path: ["where"],
        message: "Where is required for a bug",
      });
    }
  });

export type ContactInquirySubmit = z.infer<typeof contactInquirySubmitSchema>;

export function isContactHoneypotTripped(body: unknown): boolean {
  if (!body || typeof body !== "object") return false;
  const website = (body as { website?: unknown }).website;
  return typeof website === "string" && website.trim().length > 0;
}

export function resolveContactLocale(raw?: string | null): ContactLocale {
  const value = raw?.trim().toLowerCase().slice(0, 2);
  if (value === "de" || value === "ru") return value;
  return "en";
}

export function normalizeContactEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function contactMessagePreview(message: string, max = 180): string {
  const trimmed = message.replace(/\s+/g, " ").trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max - 1).trimEnd()}…`;
}

export type ContactIntakeDecision = "ok" | "rate" | "duplicate";

export function decideContactIntake(input: {
  emailCount: number;
  /** Null when the request has no client IP. */
  ipCount: number | null;
  globalCount: number;
  duplicate: boolean;
}): ContactIntakeDecision {
  if (input.duplicate) return "duplicate";
  const limits = CONTACT_INTAKE_LIMITS;
  if (input.emailCount >= limits.emailPerHour) return "rate";
  if (input.ipCount != null && input.ipCount >= limits.ipPerHour) return "rate";
  if (input.globalCount >= limits.globalPerHour) return "rate";
  return "ok";
}

export function storedContactScreenshot(raw: string | null): string | null {
  if (!raw) return null;
  const parsed = stripDataUrlToBase64(raw);
  if (!parsed || !isAllowedFeedbackImageMime(parsed.mime)) {
    throw new Error("SCREENSHOT");
  }
  if (parsed.base64.length > FEEDBACK_SCREENSHOT_BASE64_MAX) {
    throw new Error("SCREENSHOT");
  }
  if (estimateBase64ByteLength(parsed.base64) > 5 * 1024 * 1024) {
    throw new Error("SCREENSHOT");
  }
  const stored = encodeFeedbackScreenshotStorage(parsed.base64, parsed.mime);
  if (stored.length > 3_000_000) throw new Error("SCREENSHOT");
  return stored;
}

const IPV4 = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const IPV6 = /^[0-9a-f:]+$/i;

export function contactClientIp(raw: string | null | undefined): string | null {
  const first = raw?.split(",")[0]?.trim() ?? "";
  if (!first || first.length > 64) return null;
  if (IPV4.test(first) || (first.includes(":") && IPV6.test(first))) {
    return first;
  }
  return null;
}
