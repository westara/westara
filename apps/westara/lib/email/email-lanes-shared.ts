/**
 * Three lanes: Zoho humans, Resend transactional, Resend notes.
 * Notes consent is `product_notes` (privacy §21). `news.westara.io` is reserved.
 * Pure — no SDK, no HTTP, no secrets.
 * SSOT: docs/email.md
 */

export const WESTARA_APEX_MAIL_DOMAIN = "westara.io";
export const WESTARA_TRANSACTIONAL_MAIL_DOMAIN = "mail.westara.io";
export const WESTARA_TRANSACTIONAL_BOUNCE_DOMAIN = "send.westara.io";
export const WESTARA_MARKETING_MAIL_DOMAIN = "news.westara.io";

export const EMAIL_LANES = {
  human: {
    provider: "zoho",
    domain: WESTARA_APEX_MAIL_DOMAIN,
  },
  transactional: {
    provider: "resend",
    domain: WESTARA_TRANSACTIONAL_MAIL_DOMAIN,
    fromExample: "Westara <notifications@mail.westara.io>",
  },
  marketing: {
    provider: "resend",
    domain: WESTARA_MARKETING_MAIL_DOMAIN,
    fromExample: "Westara <hello@news.westara.io>",
  },
} as const;

export type EmailLaneId = keyof typeof EMAIL_LANES;

/** Host after the last @, lowercased, trailing `>` stripped. */
export function emailFromHost(
  emailFrom: string | null | undefined,
): string | null {
  const normalized = emailFrom?.trim().toLowerCase() ?? "";
  if (!normalized) return null;
  const at = normalized.lastIndexOf("@");
  if (at < 0) return null;
  const host = normalized
    .slice(at + 1)
    .replace(/>+$/, "")
    .trim();
  return host || null;
}

/** Local-part before @, lowercased (strips a display-name wrapper). */
export function emailFromLocalPart(
  emailFrom: string | null | undefined,
): string | null {
  const normalized = emailFrom?.trim().toLowerCase() ?? "";
  if (!normalized) return null;
  const at = normalized.lastIndexOf("@");
  if (at < 0) return null;
  const beforeAt = normalized.slice(0, at);
  const lt = beforeAt.lastIndexOf("<");
  const local = (lt >= 0 ? beforeAt.slice(lt + 1) : beforeAt).trim();
  return local || null;
}

const NOREPLY_LOCAL_PARTS = new Set([
  "noreply",
  "no-reply",
  "no_reply",
  "donotreply",
  "do-not-reply",
  "do_not_reply",
]);

/**
 * Resend Deliverability Insights: "Don't use no-reply".
 * One-way From addresses lower trust; providers score reply engagement.
 * Westara still routes replies via Reply-To support@ — the local-part just
 * must not advertise that nobody is listening.
 */
export function isNoreplyFromAddress(
  emailFrom: string | null | undefined,
): boolean {
  const local = emailFromLocalPart(emailFrom);
  return local != null && NOREPLY_LOCAL_PARTS.has(local);
}

export function isLegacyApexTransactionalFrom(
  emailFrom: string | null | undefined,
): boolean {
  return emailFromHost(emailFrom) === WESTARA_APEX_MAIL_DOMAIN;
}

export function isTargetMailTransactionalFrom(
  emailFrom: string | null | undefined,
): boolean {
  return emailFromHost(emailFrom) === WESTARA_TRANSACTIONAL_MAIL_DOMAIN;
}

export function isTransactionalBounceFrom(
  emailFrom: string | null | undefined,
): boolean {
  return emailFromHost(emailFrom) === WESTARA_TRANSACTIONAL_BOUNCE_DOMAIN;
}

export function isMarketingFromAddress(
  emailFrom: string | null | undefined,
): boolean {
  return emailFromHost(emailFrom) === WESTARA_MARKETING_MAIL_DOMAIN;
}

/**
 * Valid transactional From.
 * Live header is `mail.westara.io`. Apex `@westara.io` is legacy-accepted.
 * Bounce, marketing, and sandbox hosts are not transactional From.
 */
export function isTransactionalFromAddress(
  emailFrom: string | null | undefined,
): boolean {
  return (
    isLegacyApexTransactionalFrom(emailFrom) ||
    isTargetMailTransactionalFrom(emailFrom)
  );
}

/** Brevo keys look like `xkeysib-…`. Presence only — never log the value. */
export function isValidBrevoApiKey(value: string | null | undefined): boolean {
  const trimmed = value?.trim();
  return Boolean(trimmed?.startsWith("xkeysib-"));
}
