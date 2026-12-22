/**
 * Pure invite email HTML (no server-only) — Vitest + send path.
 * Copy lives in `household-invite-email-copy-shared.ts` (all app locales).
 */

import {
  buildWestaraBrandedEmailHtml,
  buildWestaraEmailCtaButtonHtml,
  escapeEmailHtml,
} from "@captain/brand-shared";

import { householdInviteEmailCopy } from "@/lib/auth/household-invite-email-copy-shared";
import { fillEmailCopy } from "@/lib/email/email-copy-fill-shared";
import type { AppRequestLocale } from "@/lib/i18n/app-request-locale-shared";

export function buildHouseholdInviteUrl(
  baseUrl: string,
  token: string,
): string {
  const url = new URL("/invite", baseUrl);
  url.searchParams.set("token", token);
  return url.toString();
}

type InviteFields = {
  householdName: string;
  inviterName: string;
  roleLabel: string;
};

function inviteIntro(
  locale: AppRequestLocale,
  input: InviteFields,
  toSafe: (value: string) => string,
): string {
  return fillEmailCopy(householdInviteEmailCopy(locale).intro, {
    inviter: toSafe(input.inviterName),
    household: toSafe(input.householdName),
    role: toSafe(input.roleLabel),
  });
}

/** Subject line. CR/LF stripped from the household name (header injection). */
export function buildHouseholdInviteEmailSubject(
  householdName: string,
  locale: AppRequestLocale = "en",
): string {
  const safeHousehold = householdName.replace(/[\r\n]+/g, " ").trim();
  return fillEmailCopy(householdInviteEmailCopy(locale).subject, {
    household: safeHousehold,
  });
}

/** Plain-text alternative for HTML-only clients (iCloud / Outlook). */
export function buildHouseholdInviteEmailText(input: {
  inviteUrl: string;
  householdName: string;
  inviterName: string;
  roleLabel: string;
  legalFooterText?: string;
  locale?: AppRequestLocale;
}): string {
  const locale = input.locale ?? "en";
  const copy = householdInviteEmailCopy(locale);
  const lines = [
    copy.headline,
    "",
    inviteIntro(locale, input, (value) => value),
    "",
    `${copy.cta}: ${input.inviteUrl}`,
    `${copy.expires} ${copy.signup}`,
  ];
  const footer = input.legalFooterText?.trim();
  if (footer) lines.push("", footer);
  return lines.join("\n");
}

/** Pure HTML body for invite mail (escaped tenant fields). */
export function buildHouseholdInviteEmailHtml(input: {
  assetOrigin: string;
  inviteUrl: string;
  householdName: string;
  inviterName: string;
  roleLabel: string;
  legalFooterHtml?: string;
  locale?: AppRequestLocale;
}): string {
  const locale = input.locale ?? "en";
  const copy = householdInviteEmailCopy(locale);
  return buildWestaraBrandedEmailHtml({
    assetOrigin: input.assetOrigin,
    headline: copy.headline,
    introHtml: inviteIntro(locale, input, escapeEmailHtml),
    ctaHtml: buildWestaraEmailCtaButtonHtml(input.inviteUrl, copy.cta),
    expiresHtml: `${escapeEmailHtml(copy.expires)}<br />${escapeEmailHtml(copy.signup)}`,
    legalFooterHtml: input.legalFooterHtml,
    preheader: inviteIntro(locale, input, (value) => value),
    align: "center",
  });
}
