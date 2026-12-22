import "server-only";

import { and, eq } from "drizzle-orm";

import { withOwnerDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { emailConsent } from "@/lib/db/domain-schema";
import { logger } from "@/lib/logger";
import {
  isDemoTenantEmail,
  isExcludedFromRealMetrics,
} from "@/lib/ops/fixture-tenant-shared";
import { consumeUserRateLimit } from "@/lib/rate-limit";

import {
  getEmailNotesOpsCounts,
  issueNotesUnsubscribeUrl,
} from "./email-notes-consent";
import {
  EMAIL_NOTES_CHANNEL,
  isEmailNotesConsentStatus,
} from "./email-notes-consent-shared";
import {
  notesProductOrigin,
  sendProductNotesDraftEmail,
} from "./email-notes-mail";
import {
  assertNotesDraftSendReady,
  buildNotesDraftAudience,
  EMAIL_NOTES_DRAFT_SEND_CAP,
  isEligibleNotesRecipient,
  type NotesDraftAudience,
  type NotesDraftPreviewResult,
  type NotesDraftSendResult,
  parseNotesDraftInput,
} from "./email-notes-send-shared";

const SEND_CONCURRENCY = 5;

export type ConfirmedNotesRecipient = {
  userId: string;
  email: string;
  locale: string | null;
};

export async function listConfirmedNotesRecipients(): Promise<{
  recipients: ConfirmedNotesRecipient[];
  skippedUnverified: number;
  skippedFixture: number;
}> {
  const rows = await withOwnerDb(async (db) => {
    return db
      .select({
        userId: emailConsent.userId,
        status: emailConsent.status,
        locale: emailConsent.locale,
        emailAtConsent: emailConsent.emailAtConsent,
        email: users.email,
        emailVerified: users.emailVerified,
      })
      .from(emailConsent)
      .innerJoin(users, eq(users.id, emailConsent.userId))
      .where(
        and(
          eq(emailConsent.channel, EMAIL_NOTES_CHANNEL),
          eq(emailConsent.status, "confirmed"),
        ),
      );
  });

  const recipients: ConfirmedNotesRecipient[] = [];
  let skippedUnverified = 0;
  let skippedFixture = 0;
  for (const row of rows) {
    if (!row.userId) continue;
    const status = isEmailNotesConsentStatus(row.status) ? row.status : "none";
    const emailVerified = Boolean(row.emailVerified);
    const email = row.email?.trim().toLowerCase() ?? "";
    if (
      isExcludedFromRealMetrics(email, { includeSharedE2eCaptain: true }) ||
      isDemoTenantEmail(email)
    ) {
      skippedFixture += 1;
      continue;
    }
    if (
      !isEligibleNotesRecipient({
        status,
        email,
        emailVerified,
        emailAtConsent: row.emailAtConsent,
      })
    ) {
      skippedUnverified += 1;
      continue;
    }
    recipients.push({
      userId: row.userId,
      email,
      locale: row.locale,
    });
  }

  return { recipients, skippedUnverified, skippedFixture };
}

async function buildAudience(
  eligible: number,
  skippedUnverified: number,
  skippedFixture: number,
): Promise<NotesDraftAudience> {
  const counts = await getEmailNotesOpsCounts();
  return buildNotesDraftAudience({
    eligible,
    pending: counts.pending,
    withdrawn: counts.withdrawn,
    neverAsked: counts.neverAsked,
    skippedUnverified,
    skippedFixture,
    cap: EMAIL_NOTES_DRAFT_SEND_CAP,
  });
}

export type NotesDraftSendOutcome =
  | { ok: true; result: NotesDraftPreviewResult | NotesDraftSendResult }
  | { ok: false; error: string; status: number };

/**
 * Preview (default) or send a notes draft to confirmed captains only.
 * Live send requires a matching confirmCount from the preview.
 */
export async function previewOrSendNotesDraft(input: {
  subject: unknown;
  body: unknown;
  dryRun: boolean;
  confirmCount?: number | null;
  actorUserId: string;
}): Promise<NotesDraftSendOutcome> {
  const parsed = parseNotesDraftInput({
    subject: input.subject,
    body: input.body,
  });
  if (!parsed.ok) {
    return { ok: false, error: parsed.error, status: 400 };
  }

  const { recipients, skippedUnverified, skippedFixture } =
    await listConfirmedNotesRecipients();
  const audience = await buildAudience(
    recipients.length,
    skippedUnverified,
    skippedFixture,
  );

  if (input.dryRun) {
    return {
      ok: true,
      result: {
        dryRun: true,
        subject: parsed.subject,
        body: parsed.body,
        audience,
      },
    };
  }

  const ready = assertNotesDraftSendReady({
    eligibleCount: recipients.length,
    confirmCount: input.confirmCount,
    cap: EMAIL_NOTES_DRAFT_SEND_CAP,
  });
  if (!ready.ok) {
    return { ok: false, error: ready.error, status: 409 };
  }

  await consumeUserRateLimit(input.actorUserId, "ops_notes_draft_send");

  const origin = notesProductOrigin();
  const openUrl = `${origin.replace(/\/$/, "")}/bridge`;
  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (let i = 0; i < recipients.length; i += SEND_CONCURRENCY) {
    const batch = recipients.slice(i, i + SEND_CONCURRENCY);
    const outcomes = await Promise.all(
      batch.map(async (recipient) => {
        const links = await issueNotesUnsubscribeUrl(recipient.userId, origin);
        if (!links) return "skipped" as const;
        const ok = await sendProductNotesDraftEmail({
          email: recipient.email,
          locale: recipient.locale,
          subject: parsed.subject,
          body: parsed.body,
          openUrl,
          unsubscribePageUrl: links.pageUrl,
          unsubscribeApiUrl: links.apiUrl,
        });
        return ok ? ("sent" as const) : ("failed" as const);
      }),
    );
    for (const outcome of outcomes) {
      if (outcome === "sent") sent += 1;
      else if (outcome === "skipped") skipped += 1;
      else failed += 1;
    }
  }

  logger.info("comms.email_notes.draft_batch", {
    actorUserId: input.actorUserId,
    eligible: recipients.length,
    sent,
    skipped,
    failed,
  });

  return {
    ok: true,
    result: {
      dryRun: false,
      subject: parsed.subject,
      audience,
      sent,
      skipped,
      failed,
    },
  };
}
