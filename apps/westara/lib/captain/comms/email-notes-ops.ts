import "server-only";

import { count, eq, sql } from "drizzle-orm";

import { withOwnerDb } from "@/lib/db";
import { profiles } from "@/lib/db/auth-schema";
import { emailConsent } from "@/lib/db/domain-schema";

import {
  EMAIL_NOTES_CHANNEL,
  type EmailNotesConsentStatus,
  type EmailNotesOpsCounts,
  isEmailNotesConsentStatus,
} from "./email-notes-consent-shared";

export async function getEmailNotesOpsCounts(): Promise<EmailNotesOpsCounts> {
  return withOwnerDb(async (db) => {
    const [totals] = await db.select({ captains: count() }).from(profiles);

    const rows = await db
      .select({
        status: emailConsent.status,
        dismissed: sql<number>`count(*) filter (where ${emailConsent.promptDismissedAt} is not null)::int`,
        n: count(),
      })
      .from(emailConsent)
      .where(eq(emailConsent.channel, EMAIL_NOTES_CHANNEL))
      .groupBy(emailConsent.status);

    const byStatus: Record<EmailNotesConsentStatus, number> = {
      none: 0,
      pending: 0,
      confirmed: 0,
      withdrawn: 0,
    };
    let dismissed = 0;
    let withRow = 0;
    for (const row of rows) {
      const status = isEmailNotesConsentStatus(row.status)
        ? row.status
        : "none";
      byStatus[status] += row.n;
      dismissed += Number(row.dismissed) || 0;
      withRow += row.n;
    }

    const [welcomeRow] = await db
      .select({
        n: sql<number>`count(*) filter (where ${emailConsent.welcomeSentAt} is not null)::int`,
      })
      .from(emailConsent)
      .where(eq(emailConsent.channel, EMAIL_NOTES_CHANNEL));

    return {
      pending: byStatus.pending,
      confirmed: byStatus.confirmed,
      withdrawn: byStatus.withdrawn,
      dismissed,
      neverAsked: Math.max(0, (totals?.captains ?? 0) - withRow),
      welcomeSent: Number(welcomeRow?.n) || 0,
    };
  });
}
