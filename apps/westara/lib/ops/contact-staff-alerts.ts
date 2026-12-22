import "server-only";

import { and, eq, inArray, isNull } from "drizzle-orm";
import { WESTARA_TRANSACTIONAL_REPLY_TO } from "@/lib/auth/email-provider-shared";
import { getAppBaseUrl } from "@/lib/billing/config";
import { buildContactStaffAlertEmail } from "@/lib/captain/contact/contact-inquiry-email-shared";
import type {
  ContactLocale,
  ContactPlan,
  ContactTopic,
  ContactWhere,
} from "@/lib/captain/contact/contact-inquiry-shared";
import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { staffFeedbackAlerts, staffRoles } from "@/lib/db/schema";
import { resolveEmailLegalFooter } from "@/lib/email/email-legal-footer";
import {
  isResendConfigured,
  sendCaptainEmail,
} from "@/lib/email/resend-client";
import { logger } from "@/lib/logger";
import { roleGrantsPermission } from "@/lib/ops/staff-permissions-shared";
import {
  getLegacyAdminUserIds,
  isStaffRole,
} from "@/lib/ops/staff-roles-shared";

async function staffAlertEmails(): Promise<string[]> {
  const legacyAdmins = getLegacyAdminUserIds();
  const rows = await withServiceDb(async (db) => {
    const prefs = await db
      .select({
        userId: staffFeedbackAlerts.userId,
        email: users.email,
      })
      .from(staffFeedbackAlerts)
      .innerJoin(users, eq(users.id, staffFeedbackAlerts.userId))
      .where(eq(staffFeedbackAlerts.emailEnabled, true));
    if (prefs.length === 0) return [];

    const roleRows = await db
      .select({ userId: staffRoles.userId, role: staffRoles.role })
      .from(staffRoles)
      .where(
        and(
          inArray(
            staffRoles.userId,
            prefs.map((row) => row.userId),
          ),
          isNull(staffRoles.revokedAt),
        ),
      );

    const rolesByUser = new Map<string, string[]>();
    for (const row of roleRows) {
      const list = rolesByUser.get(row.userId) ?? [];
      list.push(row.role);
      rolesByUser.set(row.userId, list);
    }

    return prefs
      .filter((row) => {
        if (legacyAdmins.has(row.userId)) return true;
        return (rolesByUser.get(row.userId) ?? []).some(
          (role) =>
            isStaffRole(role) && roleGrantsPermission(role, "feedback:view"),
        );
      })
      .map((row) => row.email.trim().toLowerCase())
      .filter((email) => email.length > 0);
  });
  return rows;
}

/** support@ plus operators who turned on feedback email alerts. No WhatsApp. */
export async function notifyContactInquiry(input: {
  inquiryId: string;
  name: string;
  email: string;
  topic: ContactTopic;
  where: ContactWhere | null;
  plan: ContactPlan | null;
  locale: ContactLocale;
  message: string;
  hasScreenshot: boolean;
}): Promise<void> {
  if (!isResendConfigured() && process.env.NODE_ENV === "development") {
    logger.debug("contact.staff_alert.dev", { inquiryId: input.inquiryId });
    return;
  }

  try {
    const footer = await resolveEmailLegalFooter({ locale: "en" });
    const mail = buildContactStaffAlertEmail({
      assetOrigin: getAppBaseUrl(),
      inquiryId: input.inquiryId,
      name: input.name,
      email: input.email,
      topic: input.topic,
      where: input.where,
      plan: input.plan,
      locale: input.locale,
      message: input.message,
      hasScreenshot: input.hasScreenshot,
      legalFooterHtml: footer.html,
    });
    if (!mail) return;

    const recipients = new Set<string>([
      WESTARA_TRANSACTIONAL_REPLY_TO.toLowerCase(),
    ]);
    for (const email of await staffAlertEmails()) recipients.add(email);

    await Promise.all(
      [...recipients].map(async (to) => {
        const sent = await sendCaptainEmail({
          to,
          subject: mail.subject,
          html: mail.html,
          text: mail.text,
          actor: { email: input.email },
        });
        if (!sent.ok) {
          logger.warn("contact.staff_alert.send_failed", {
            inquiryId: input.inquiryId,
            configured: sent.configured,
          });
        }
      }),
    );
    logger.info("contact.staff_alert.sent", {
      inquiryId: input.inquiryId,
      recipients: recipients.size,
    });
  } catch (err) {
    logger.warn("contact.staff_alert_failed", {
      inquiryId: input.inquiryId,
      error: err instanceof Error ? err.message : "unknown",
    });
  }
}
