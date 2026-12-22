import { z } from "zod";

/**
 * Slim "Hilfe & Kontakt" (port of PR #24). Signed-in users only; the server
 * fills name, e-mail, household and tarif from the session, never the body.
 */
export const HELP_CONTACT_CATEGORIES = [
  "question",
  "bug",
  "billing",
  "privacy",
  "feature_request",
  "other",
] as const;

export type HelpContactCategory = (typeof HELP_CONTACT_CATEGORIES)[number];

export const HELP_CONTACT_SUBJECT_MAX = 160;
export const HELP_CONTACT_MESSAGE_MIN = 10;
export const HELP_CONTACT_MESSAGE_MAX = 5000;

export const helpContactInputSchema = z.object({
  category: z.enum(HELP_CONTACT_CATEGORIES),
  subject: z.string().trim().min(3).max(HELP_CONTACT_SUBJECT_MAX),
  message: z
    .string()
    .trim()
    .min(HELP_CONTACT_MESSAGE_MIN)
    .max(HELP_CONTACT_MESSAGE_MAX),
});

export type HelpContactInput = z.output<typeof helpContactInputSchema>;

/** Billing and privacy tickets may touch contract or GDPR records. */
export function isContractRelevantCategory(
  category: HelpContactCategory,
): boolean {
  return category === "billing" || category === "privacy";
}

const HOUR_MS = 60 * 60 * 1000;

/**
 * First-reply target: two working days (Mon–Fri) after `now`. Weekends do
 * not count; public holidays are not modelled here.
 */
export function helpContactSlaDueAt(now: Date): Date {
  const due = new Date(now.getTime());
  let added = 0;
  while (added < 2) {
    due.setTime(due.getTime() + 24 * HOUR_MS);
    const day = due.getUTCDay();
    if (day !== 0 && day !== 6) added += 1;
  }
  return due;
}

/** Same user, same subject + message, same UTC day → one ticket. */
export function helpContactIdempotencySeed(
  userId: string,
  input: HelpContactInput,
  now: Date,
): string {
  return [
    userId,
    input.category,
    input.subject.toLowerCase(),
    input.message,
    now.toISOString().slice(0, 10),
  ].join("|");
}
