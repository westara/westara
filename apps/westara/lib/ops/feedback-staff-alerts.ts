import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { and, eq, inArray, isNotNull, isNull, or } from "drizzle-orm";

import { getAppBaseUrl } from "@/lib/billing/config";
import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import {
  staffFeedbackAlertDeliveries,
  staffFeedbackAlerts,
  staffRoles,
} from "@/lib/db/staff-schema";
import {
  isResendConfigured,
  sendCaptainEmail,
} from "@/lib/email/resend-client";
import { logger } from "@/lib/logger";
import { buildFeedbackStaffAlertEmail } from "@/lib/ops/feedback-staff-alert-email-shared";
import {
  type FeedbackAlertChannel,
  type FeedbackAlertPrefPatch,
  type FeedbackAlertPrefView,
  feedbackAlertPrefView,
  feedbackAlertTopicParameter,
  isFeedbackAlertConfirmToken,
  planFeedbackAlertPrefUpdate,
  type StoredFeedbackAlertPref,
  whatsAppRecipientDigits,
} from "@/lib/ops/feedback-staff-alerts-shared";
import { roleGrantsPermission } from "@/lib/ops/staff-permissions-shared";
import {
  getLegacyAdminUserIds,
  isStaffRole,
} from "@/lib/ops/staff-roles-shared";
import {
  getWhatsAppCloudConfig,
  sendWhatsAppTemplate,
} from "@/lib/ops/whatsapp-cloud-client";
import { consumeUserRateLimit } from "@/lib/rate-limit";

const CONFIRM_RATE_ACTION = "ops_feedback_alert_confirm" as const;

type AlertRow = {
  emailEnabled: boolean;
  whatsappE164: string | null;
  whatsappOptInAt: Date | null;
  whatsappPendingE164: string | null;
  whatsappConfirmTokenHash: string | null;
  whatsappConfirmExpiresAt: Date | null;
};

function hashConfirmToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function newConfirmToken(): string {
  return randomBytes(32).toString("base64url");
}

function storedFromRow(row: AlertRow | null): StoredFeedbackAlertPref {
  return {
    emailEnabled: row?.emailEnabled ?? false,
    whatsappE164: row?.whatsappE164 ?? null,
    whatsappPendingE164: row?.whatsappPendingE164 ?? null,
    whatsappConfirmExpiresAt:
      row?.whatsappConfirmExpiresAt?.toISOString() ?? null,
  };
}

function viewFor(
  loginEmail: string,
  pref: StoredFeedbackAlertPref,
  nowMs: number,
): FeedbackAlertPrefView {
  return feedbackAlertPrefView({
    loginEmail,
    emailAvailable: isResendConfigured(),
    whatsappAvailable: getWhatsAppCloudConfig() != null,
    pref,
    nowMs,
  });
}

async function loadOperator(
  userId: string,
): Promise<{ email: string; row: AlertRow | null } | null> {
  return withServiceDb(async (db) => {
    const [user] = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (!user) return null;
    const [row] = await db
      .select({
        emailEnabled: staffFeedbackAlerts.emailEnabled,
        whatsappE164: staffFeedbackAlerts.whatsappE164,
        whatsappOptInAt: staffFeedbackAlerts.whatsappOptInAt,
        whatsappPendingE164: staffFeedbackAlerts.whatsappPendingE164,
        whatsappConfirmTokenHash: staffFeedbackAlerts.whatsappConfirmTokenHash,
        whatsappConfirmExpiresAt: staffFeedbackAlerts.whatsappConfirmExpiresAt,
      })
      .from(staffFeedbackAlerts)
      .where(eq(staffFeedbackAlerts.userId, userId))
      .limit(1);
    return { email: user.email, row: row ?? null };
  });
}

export async function getFeedbackAlertPref(
  userId: string,
): Promise<FeedbackAlertPrefView | null> {
  const loaded = await loadOperator(userId);
  if (!loaded) return null;
  return viewFor(loaded.email, storedFromRow(loaded.row), Date.now());
}

export async function updateFeedbackAlertPref(
  userId: string,
  patch: FeedbackAlertPrefPatch,
): Promise<
  | {
      ok: true;
      pref: FeedbackAlertPrefView;
      confirmSent: boolean | null;
      confirmError: string | null;
    }
  | { ok: false; status: number; error: string }
> {
  const loaded = await loadOperator(userId);
  if (!loaded) {
    return { ok: false, status: 404, error: "Operator not found" };
  }

  const nowMs = Date.now();
  const current = storedFromRow(loaded.row);
  const planned = planFeedbackAlertPrefUpdate(current, patch, nowMs);
  if (planned.issueConfirmToken && getWhatsAppCloudConfig() == null) {
    return {
      ok: false,
      status: 400,
      error: "WhatsApp is not set up on this deployment",
    };
  }

  if (planned.issueConfirmToken) {
    await consumeUserRateLimit(userId, CONFIRM_RATE_ACTION);
  }

  const token = planned.issueConfirmToken ? newConfirmToken() : null;
  const now = new Date(nowMs);
  const expires = planned.whatsappConfirmExpiresAt
    ? new Date(planned.whatsappConfirmExpiresAt)
    : null;
  let optInAt: Date | null = null;
  if (planned.whatsappE164) {
    optInAt =
      loaded.row?.whatsappE164 === planned.whatsappE164
        ? (loaded.row.whatsappOptInAt ?? now)
        : now;
  }
  const tokenHash = token
    ? hashConfirmToken(token)
    : planned.whatsappPendingE164
      ? (loaded.row?.whatsappConfirmTokenHash ?? null)
      : null;

  await withServiceDb(async (db) => {
    await db
      .insert(staffFeedbackAlerts)
      .values({
        userId,
        emailEnabled: planned.emailEnabled,
        whatsappE164: planned.whatsappE164,
        whatsappOptInAt: optInAt,
        whatsappPendingE164: planned.whatsappPendingE164,
        whatsappConfirmTokenHash: tokenHash,
        whatsappConfirmExpiresAt: expires,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: staffFeedbackAlerts.userId,
        set: {
          emailEnabled: planned.emailEnabled,
          whatsappE164: planned.whatsappE164,
          whatsappOptInAt: optInAt,
          whatsappPendingE164: planned.whatsappPendingE164,
          whatsappConfirmTokenHash: tokenHash,
          whatsappConfirmExpiresAt: expires,
          updatedAt: now,
        },
      });
  });

  let confirmSent: boolean | null = null;
  let confirmError: string | null = null;
  if (token && planned.whatsappPendingE164) {
    confirmSent = false;
    const digits = whatsAppRecipientDigits(planned.whatsappPendingE164);
    const whatsapp = getWhatsAppCloudConfig();
    if (!digits || !whatsapp) {
      confirmError = "WhatsApp is not set up on this deployment";
    } else {
      const sent = await sendWhatsAppTemplate({
        toDigits: digits,
        templateName: whatsapp.confirmTemplate,
        languageCode: whatsapp.confirmTemplateLang,
        bodyParameters: [],
        urlButtonSuffix: token,
      });
      confirmSent = sent.ok;
      if (!sent.ok) confirmError = sent.error;
    }
  }

  return {
    ok: true,
    pref: viewFor(
      loaded.email,
      {
        emailEnabled: planned.emailEnabled,
        whatsappE164: planned.whatsappE164,
        whatsappPendingE164: planned.whatsappPendingE164,
        whatsappConfirmExpiresAt: planned.whatsappConfirmExpiresAt,
      },
      nowMs,
    ),
    confirmSent,
    confirmError,
  };
}

export async function confirmFeedbackAlertWhatsapp(
  userId: string,
  token: string,
): Promise<
  | { ok: true; pref: FeedbackAlertPrefView }
  | { ok: false; status: number; error: string }
> {
  if (!isFeedbackAlertConfirmToken(token)) {
    return {
      ok: false,
      status: 400,
      error: "Confirmation link is invalid or expired",
    };
  }

  await consumeUserRateLimit(userId, CONFIRM_RATE_ACTION);
  const hash = hashConfirmToken(token);
  const now = new Date();

  const loaded = await withServiceDb(async (db) => {
    const [user] = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (!user) return null;
    const [row] = await db
      .select({
        emailEnabled: staffFeedbackAlerts.emailEnabled,
        whatsappE164: staffFeedbackAlerts.whatsappE164,
        whatsappOptInAt: staffFeedbackAlerts.whatsappOptInAt,
        whatsappPendingE164: staffFeedbackAlerts.whatsappPendingE164,
        whatsappConfirmTokenHash: staffFeedbackAlerts.whatsappConfirmTokenHash,
        whatsappConfirmExpiresAt: staffFeedbackAlerts.whatsappConfirmExpiresAt,
      })
      .from(staffFeedbackAlerts)
      .where(
        and(
          eq(staffFeedbackAlerts.userId, userId),
          eq(staffFeedbackAlerts.whatsappConfirmTokenHash, hash),
        ),
      )
      .limit(1);
    return { email: user.email, row: row ?? null };
  });

  if (!loaded) {
    return { ok: false, status: 404, error: "Operator not found" };
  }

  const pending = loaded.row?.whatsappPendingE164;
  const expires = loaded.row?.whatsappConfirmExpiresAt;
  if (!pending || !expires || expires.getTime() <= now.getTime()) {
    return {
      ok: false,
      status: 400,
      error: "Confirmation link is invalid or expired",
    };
  }

  await withServiceDb(async (db) => {
    await db
      .update(staffFeedbackAlerts)
      .set({
        whatsappE164: pending,
        whatsappOptInAt: now,
        whatsappPendingE164: null,
        whatsappConfirmTokenHash: null,
        whatsappConfirmExpiresAt: null,
        updatedAt: now,
      })
      .where(eq(staffFeedbackAlerts.userId, userId));
  });

  return {
    ok: true,
    pref: viewFor(
      loaded.email,
      {
        emailEnabled: loaded.row?.emailEnabled ?? false,
        whatsappE164: pending,
        whatsappPendingE164: null,
        whatsappConfirmExpiresAt: null,
      },
      now.getTime(),
    ),
  };
}

type AlertRecipient = {
  userId: string;
  email: string;
  emailEnabled: boolean;
  whatsappE164: string | null;
};

async function listFeedbackAlertRecipients(): Promise<AlertRecipient[]> {
  const legacyAdmins = getLegacyAdminUserIds();
  return withServiceDb(async (db) => {
    const prefs = await db
      .select({
        userId: staffFeedbackAlerts.userId,
        email: users.email,
        emailEnabled: staffFeedbackAlerts.emailEnabled,
        whatsappE164: staffFeedbackAlerts.whatsappE164,
      })
      .from(staffFeedbackAlerts)
      .innerJoin(users, eq(users.id, staffFeedbackAlerts.userId))
      .where(
        or(
          eq(staffFeedbackAlerts.emailEnabled, true),
          isNotNull(staffFeedbackAlerts.whatsappE164),
        ),
      );

    const wanted = prefs.filter(
      (row) => row.emailEnabled || Boolean(row.whatsappE164),
    );
    if (wanted.length === 0) return [];

    const roleRows = await db
      .select({ userId: staffRoles.userId, role: staffRoles.role })
      .from(staffRoles)
      .where(
        and(
          inArray(
            staffRoles.userId,
            wanted.map((row) => row.userId),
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

    return wanted.filter((row) => {
      if (legacyAdmins.has(row.userId)) return true;
      return (rolesByUser.get(row.userId) ?? []).some(
        (role) =>
          isStaffRole(role) && roleGrantsPermission(role, "feedback:view"),
      );
    });
  });
}

async function claimAlertDelivery(
  feedbackId: string,
  userId: string,
  channel: FeedbackAlertChannel,
): Promise<boolean> {
  const claimed = await withServiceDb(async (db) =>
    db
      .insert(staffFeedbackAlertDeliveries)
      .values({ feedbackId, userId, channel })
      .onConflictDoNothing()
      .returning({
        feedbackId: staffFeedbackAlertDeliveries.feedbackId,
      }),
  );
  return claimed.length > 0;
}

export async function notifyFeedbackStaffAlerts(input: {
  feedbackId: string;
  userId?: string;
  topic: string;
  sentiment: string;
  pageUrl: string | null;
  body: string;
  hasScreenshot: boolean;
  replyRequested?: boolean;
}): Promise<void> {
  try {
    const recipients = await listFeedbackAlertRecipients();
    if (recipients.length === 0) return;

    const whatsapp = getWhatsAppCloudConfig();
    const needsWhatsapp = recipients.some((row) => row.whatsappE164);
    if (needsWhatsapp && !whatsapp) {
      logger.warn("feedback.staff_alert_whatsapp_unconfigured", {
        feedbackId: input.feedbackId,
      });
    }

    const origin = getAppBaseUrl();
    await Promise.all(
      recipients.map(async (recipient) => {
        if (recipient.emailEnabled && recipient.email) {
          await sendEmailAlert(input, recipient, origin);
        }
        if (recipient.whatsappE164 && whatsapp) {
          await sendWhatsappAlert(input, recipient, whatsapp);
        }
      }),
    );
  } catch (err) {
    logger.warn("feedback.staff_alert_failed", {
      feedbackId: input.feedbackId,
      error: err instanceof Error ? err.message : "unknown",
    });
  }
}

async function sendEmailAlert(
  input: {
    feedbackId: string;
    userId?: string;
    topic: string;
    sentiment: string;
    pageUrl: string | null;
    body: string;
    hasScreenshot: boolean;
    replyRequested?: boolean;
  },
  recipient: AlertRecipient,
  origin: string,
): Promise<void> {
  const claimed = await claimAlertDelivery(
    input.feedbackId,
    recipient.userId,
    "email",
  );
  if (!claimed) return;

  const mail = buildFeedbackStaffAlertEmail({
    assetOrigin: origin,
    topic: input.topic,
    sentiment: input.sentiment,
    body: input.body,
    pageUrl: input.pageUrl,
    hasScreenshot: input.hasScreenshot,
    feedbackId: input.feedbackId,
    replyRequested: input.replyRequested === true,
  });
  if (!mail) {
    logger.warn("feedback.staff_alert_email_skipped", {
      feedbackId: input.feedbackId,
    });
    return;
  }

  const sent = await sendCaptainEmail({
    to: recipient.email,
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
    actor: { userId: input.userId },
  });
  if (!sent.ok) {
    logger.warn("feedback.staff_alert_email_failed", {
      feedbackId: input.feedbackId,
      configured: sent.configured,
    });
  }
}

async function sendWhatsappAlert(
  input: {
    feedbackId: string;
    topic: string;
    sentiment: string;
    replyRequested?: boolean;
  },
  recipient: AlertRecipient,
  whatsapp: NonNullable<ReturnType<typeof getWhatsAppCloudConfig>>,
): Promise<void> {
  const digits = recipient.whatsappE164
    ? whatsAppRecipientDigits(recipient.whatsappE164)
    : null;
  if (!digits || !isFeedbackAlertConfirmToken(input.feedbackId)) return;

  const claimed = await claimAlertDelivery(
    input.feedbackId,
    recipient.userId,
    "whatsapp",
  );
  if (!claimed) return;

  const sent = await sendWhatsAppTemplate({
    toDigits: digits,
    templateName: whatsapp.alertTemplate,
    languageCode: whatsapp.alertTemplateLang,
    bodyParameters: [
      feedbackAlertTopicParameter(input.topic, input.replyRequested),
      input.sentiment,
    ],
    urlButtonSuffix: input.feedbackId,
  });
  if (!sent.ok) {
    logger.warn("feedback.staff_alert_whatsapp_failed", {
      feedbackId: input.feedbackId,
      configured: sent.configured,
    });
  }
}
