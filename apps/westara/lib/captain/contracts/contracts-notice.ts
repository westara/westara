import "server-only";

import { and, eq } from "drizzle-orm";

import { resolvePublicEmailAssetOrigin } from "@/lib/auth/email-provider-shared";
import {
  hasContractsFeature,
  markNoticeEmailsSent,
} from "@/lib/captain/contracts/contracts";
import { buildContractNoticeEmailCopy } from "@/lib/captain/contracts/contracts-notice-email-shared";
import { shouldSendContractNoticeEmail } from "@/lib/captain/contracts/contracts-notice-shared";
import { getAlertEmailEnabled } from "@/lib/captain/profile/user-settings";
import { withUserDb } from "@/lib/db";
import { listContractNoticeEmailUsers } from "@/lib/db/cron-queries";
import { householdContracts } from "@/lib/db/domain-schema";
import { resolveEmailLegalFooter } from "@/lib/email/email-legal-footer";
import {
  isResendConfigured,
  sendCaptainEmail,
} from "@/lib/email/resend-client";
import { resolveUserEmailLocale } from "@/lib/email/user-email-locale";
import { logger } from "@/lib/logger";

export async function sendDueContractNoticeEmails(
  todayIso = new Date().toISOString().slice(0, 10),
): Promise<{ scanned: number; emailed: number }> {
  if (!isResendConfigured()) return { scanned: 0, emailed: 0 };

  const candidates = await listContractNoticeEmailUsers();
  const origin = resolvePublicEmailAssetOrigin({
    nextAuthUrl: process.env.NEXTAUTH_URL,
    authUrl: process.env.AUTH_URL,
  });
  let emailed = 0;
  const footerByLocale = new Map<string, { html: string; text: string }>();

  for (const candidate of candidates) {
    if (!candidate.email) continue;
    try {
      // Tarif first: Free and other plans without Contracts are skipped
      // quietly instead of throwing and logging user_failed every run.
      if (!(await hasContractsFeature(candidate.userId))) continue;
      const enabled = await getAlertEmailEnabled(candidate.userId);
      if (!enabled) continue;
      const due = await withUserDb(candidate.userId, async (db) => {
        const rows = await db
          .select({
            id: householdContracts.id,
            displayName: householdContracts.displayName,
            noticeBy: householdContracts.noticeBy,
            status: householdContracts.status,
            noticeReminderSentAt: householdContracts.noticeReminderSentAt,
          })
          .from(householdContracts)
          .where(
            and(
              eq(householdContracts.userId, candidate.userId),
              eq(householdContracts.status, "active"),
            ),
          );
        return rows.filter((row) =>
          shouldSendContractNoticeEmail({
            noticeBy: row.noticeBy,
            todayIso,
            sentAtIso: row.noticeReminderSentAt?.toISOString() ?? null,
          }),
        );
      });
      if (due.length === 0) continue;
      const locale = await resolveUserEmailLocale(candidate.userId);
      let footer = footerByLocale.get(locale);
      if (!footer) {
        footer = await resolveEmailLegalFooter({ locale });
        footerByLocale.set(locale, footer);
      }
      const copy = buildContractNoticeEmailCopy({
        names: due.map((row) => row.displayName),
        contractsUrl: `${origin}/budget/contracts`,
        assetOrigin: origin,
        legalFooterHtml: footer.html,
        locale,
      });
      const result = await sendCaptainEmail({
        to: candidate.email,
        subject: copy.subject,
        text: copy.text,
        html: copy.html,
        actor: { userId: candidate.userId, email: candidate.email },
      });
      if (!result.ok) {
        logger.error("contracts.notice.email_failed", {
          error: result.error,
        });
        continue;
      }
      await markNoticeEmailsSent(
        candidate.userId,
        due.map((row) => row.id),
      );
      emailed += 1;
    } catch (error) {
      logger.error("contracts.notice.user_failed", {
        message: error instanceof Error ? error.message : "failed",
      });
    }
  }

  return { scanned: candidates.length, emailed };
}
