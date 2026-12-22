import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";

import { revalidateCaptainProfileCaches } from "@/lib/captain/profile/invalidate-profile-caches";
import { withOwnerDb, withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { emailConsent } from "@/lib/db/domain-schema";
import { logger } from "@/lib/logger";

import {
  EMAIL_NOTES_AUDIT_ACTIONS,
  recordEmailNotesAudit,
} from "./email-notes-audit";
import {
  NOTES_PRIVACY_POLICY_VERSION,
  resolveNotesCheckboxText,
} from "./email-notes-checkbox-shared";
import {
  EMAIL_NOTES_CHANNEL,
  EMAIL_NOTES_CONSENT_VERSION,
  EMAIL_NOTES_TOKEN_TTL_MS,
  EMPTY_EMAIL_NOTES_CONSENT,
  type EmailNotesConfirmMethod,
  type EmailNotesConsentSnapshot,
  type EmailNotesConsentSource,
  type EmailNotesConsentStatus,
  isEmailNotesConsentSource,
  isEmailNotesConsentStatus,
  isSafeNotesToken,
  planAccountVerificationNotesConfirm,
  planProductNotesOptIn,
  shouldSendNotesWelcome,
} from "./email-notes-consent-shared";
import {
  notesProductOrigin,
  sendProductNotesConfirmEmail,
  sendProductNotesWelcomeEmail,
} from "./email-notes-mail";
import {
  issueNotesUnsubscribeUrl,
  notesUnsubscribeTokenForRow,
} from "./email-notes-unsubscribe";

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function newToken(): string {
  return randomBytes(32).toString("hex");
}

type ConsentRow = typeof emailConsent.$inferSelect;

function rowToSnapshot(row: ConsentRow | undefined): EmailNotesConsentSnapshot {
  if (!row) return EMPTY_EMAIL_NOTES_CONSENT;
  return {
    status: isEmailNotesConsentStatus(row.status) ? row.status : "none",
    promptDismissed: Boolean(row.promptDismissedAt),
    consentVersion: row.consentVersion,
    source: isEmailNotesConsentSource(row.source) ? row.source : null,
    optedInAt: row.optedInAt?.toISOString() ?? null,
    confirmedAt: row.confirmedAt?.toISOString() ?? null,
    withdrawnAt: row.withdrawnAt?.toISOString() ?? null,
    confirmExpiresAt: row.confirmTokenExpiresAt?.toISOString() ?? null,
    welcomeSentAt: row.welcomeSentAt?.toISOString() ?? null,
  };
}

export type EmailNotesActorContext = {
  ip?: string | null;
  userAgent?: string | null;
  locale?: string | null;
  /**
   * Ignored. The server stores the catalog sentence for `locale`.
   * A client may send only {@link NOTES_CHECKBOX_TEXT_KEY}.
   */
  clientCheckboxText?: string | null;
  clientTextKey?: string | null;
};

export async function getEmailNotesConsent(
  userId: string,
): Promise<EmailNotesConsentSnapshot> {
  const row = await withOwnerDb(async (db) => {
    const [found] = await db
      .select()
      .from(emailConsent)
      .where(
        and(
          eq(emailConsent.userId, userId),
          eq(emailConsent.channel, EMAIL_NOTES_CHANNEL),
        ),
      )
      .limit(1);
    return found ?? null;
  });
  return rowToSnapshot(row ?? undefined);
}

async function loadUserEmail(userId: string): Promise<{
  email: string;
  emailVerified: boolean;
  verifiedByLink: boolean;
} | null> {
  return withServiceDb(async (db) => {
    const [row] = await db
      .select({
        email: users.email,
        emailVerified: users.emailVerified,
        verifiedByLink: users.emailVerifiedByLink,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (!row) return null;
    return {
      email: row.email,
      emailVerified: Boolean(row.emailVerified),
      verifiedByLink: row.verifiedByLink === true,
    };
  });
}

function notesProofText(
  locale: string | null | undefined,
  ctx: EmailNotesActorContext,
  storedText?: string | null,
): { checkboxText: string; policyVersion: string } {
  return {
    checkboxText: resolveNotesCheckboxText({
      locale,
      clientText: ctx.clientCheckboxText,
      clientTextKey: ctx.clientTextKey,
      storedText,
    }),
    policyVersion: NOTES_PRIVACY_POLICY_VERSION,
  };
}

export type RecordNotesOptInResult = {
  snapshot: EmailNotesConsentSnapshot;
  confirmSent: boolean;
};

/**
 * Record an explicit opt-in (signup, onboarding, or profile).
 * Link-verified accounts confirm immediately (`in_app_verified`).
 * Addresses marked verified without a link stay `pending` and get the DOI mail.
 * Unverified accounts stay `pending` with no DOI mail; the account
 * verification link confirms them (`account_verification`).
 * An existing confirmed row, including notes-v1, is not rewritten.
 */
export async function recordNotesOptIn(
  userId: string,
  source: Extract<EmailNotesConsentSource, "signup" | "onboarding" | "profile">,
  ctx: EmailNotesActorContext = {},
): Promise<RecordNotesOptInResult> {
  const existing = await getEmailNotesConsent(userId);
  const account = await loadUserEmail(userId);
  const plan = planProductNotesOptIn({
    status: existing.status,
    confirmExpiresAt: existing.confirmExpiresAt,
    account: account
      ? {
          emailVerified: account.emailVerified,
          verifiedByLink: account.verifiedByLink,
        }
      : null,
  });
  if (plan.action === "skip") {
    return { snapshot: existing, confirmSent: false };
  }

  const email = account?.email ?? null;
  const now = new Date();
  const proof = notesProofText(ctx.locale, ctx);
  const confirmed = plan.action === "confirm";
  const status: EmailNotesConsentStatus = confirmed ? "confirmed" : "pending";
  const confirmMethod: EmailNotesConfirmMethod | null = confirmed
    ? plan.method
    : null;

  const written = await withOwnerDb(async (db) => {
    const rows = await db
      .insert(emailConsent)
      .values({
        userId,
        channel: EMAIL_NOTES_CHANNEL,
        status,
        consentVersion: EMAIL_NOTES_CONSENT_VERSION,
        locale: ctx.locale ?? null,
        source,
        optedInAt: now,
        confirmedAt: confirmed ? now : null,
        withdrawnAt: null,
        endedAt: null,
        promptDismissedAt: null,
        emailAtConsent: email,
        confirmTokenHash: null,
        confirmTokenExpiresAt: null,
        unsubscribeTokenHash: null,
        ipHash: null,
        userAgent: null,
        checkboxText: proof.checkboxText,
        confirmMethod,
        policyVersion: proof.policyVersion,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [emailConsent.userId, emailConsent.channel],
        setWhere: eq(emailConsent.status, existing.status),
        set: {
          status,
          consentVersion: EMAIL_NOTES_CONSENT_VERSION,
          locale: ctx.locale ?? null,
          source,
          optedInAt: now,
          confirmedAt: confirmed ? now : null,
          withdrawnAt: null,
          endedAt: null,
          promptDismissedAt: null,
          emailAtConsent: email,
          confirmTokenHash: null,
          confirmTokenExpiresAt: null,
          unsubscribeTokenHash: null,
          ipHash: null,
          userAgent: null,
          checkboxText: proof.checkboxText,
          confirmMethod,
          policyVersion: proof.policyVersion,
          updatedAt: now,
        },
      })
      .returning({ userId: emailConsent.userId });
    return rows[0] ?? null;
  });
  if (!written) {
    const snapshot = await getEmailNotesConsent(userId);
    return { snapshot, confirmSent: false };
  }

  await recordEmailNotesAudit({
    userId,
    action: confirmed
      ? EMAIL_NOTES_AUDIT_ACTIONS.confirm
      : EMAIL_NOTES_AUDIT_ACTIONS.optIn,
    status,
    source,
    consentVersion: EMAIL_NOTES_CONSENT_VERSION,
    checkboxText: proof.checkboxText,
    confirmMethod,
    policyVersion: proof.policyVersion,
  });
  await revalidateCaptainProfileCaches(userId);

  let confirmSent = false;
  if (plan.sendConfirmMail && email) {
    confirmSent = await mintAndSendConfirmToken(userId, {
      email,
      locale: ctx.locale,
    });
  }
  if (plan.sendWelcome) {
    try {
      await sendProductNotesWelcomeIfNeeded(userId);
    } catch (error) {
      logger.error("comms.email_notes.welcome_after_in_app_failed", {
        userId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const snapshot = await getEmailNotesConsent(userId);
  return { snapshot, confirmSent };
}

async function mintAndSendConfirmToken(
  userId: string,
  input: { email: string; locale?: string | null },
): Promise<boolean> {
  const token = newToken();
  try {
    await sendProductNotesConfirmEmail({
      email: input.email,
      token,
      locale: input.locale,
    });
  } catch (error) {
    logger.error("comms.email_notes.confirm_send_failed", {
      userId,
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  }

  const now = new Date();
  const expires = new Date(now.getTime() + EMAIL_NOTES_TOKEN_TTL_MS);
  await withOwnerDb(async (db) => {
    await db
      .update(emailConsent)
      .set({
        confirmTokenHash: hashToken(token),
        confirmTokenExpiresAt: expires,
        updatedAt: now,
      })
      .where(
        and(
          eq(emailConsent.userId, userId),
          eq(emailConsent.channel, EMAIL_NOTES_CHANNEL),
          eq(emailConsent.status, "pending"),
        ),
      );
  });
  return true;
}

/**
 * A real click of a valid account-verification link confirms a pending tick
 * (`account_verification`). Does not send the separate DOI mail.
 * No pending row, or an already-confirmed row (including notes-v1), is left as-is.
 */
export async function confirmPendingNotesOnAccountVerification(
  userId: string,
): Promise<boolean> {
  const pending = await withOwnerDb(async (db) => {
    const [row] = await db
      .select({
        status: emailConsent.status,
        locale: emailConsent.locale,
        source: emailConsent.source,
        consentVersion: emailConsent.consentVersion,
        checkboxText: emailConsent.checkboxText,
        policyVersion: emailConsent.policyVersion,
      })
      .from(emailConsent)
      .where(
        and(
          eq(emailConsent.userId, userId),
          eq(emailConsent.channel, EMAIL_NOTES_CHANNEL),
        ),
      )
      .limit(1);
    return row ?? null;
  });

  const status =
    pending && isEmailNotesConsentStatus(pending.status)
      ? pending.status
      : "absent";
  const plan = planAccountVerificationNotesConfirm({
    tokenValid: true,
    status,
  });
  if (plan.action !== "confirm" || !pending) return false;

  const now = new Date();
  const stableRaw = notesUnsubscribeTokenForRow(userId, pending.consentVersion);
  const checkboxText = resolveNotesCheckboxText({
    locale: pending.locale,
    storedText: pending.checkboxText,
  });
  const policyVersion = pending.policyVersion ?? NOTES_PRIVACY_POLICY_VERSION;
  const source = isEmailNotesConsentSource(pending.source)
    ? pending.source
    : null;

  const updated = await withOwnerDb(async (db) => {
    const rows = await db
      .update(emailConsent)
      .set({
        status: "confirmed",
        confirmedAt: now,
        withdrawnAt: null,
        endedAt: null,
        confirmMethod: plan.method,
        checkboxText,
        policyVersion,
        confirmTokenHash: null,
        confirmTokenExpiresAt: null,
        unsubscribeTokenHash: stableRaw ? hashToken(stableRaw) : null,
        updatedAt: now,
      })
      .where(
        and(
          eq(emailConsent.userId, userId),
          eq(emailConsent.channel, EMAIL_NOTES_CHANNEL),
          eq(emailConsent.status, "pending"),
        ),
      )
      .returning({ userId: emailConsent.userId });
    return rows[0] ?? null;
  });
  if (!updated) return false;

  await recordEmailNotesAudit({
    userId,
    action: EMAIL_NOTES_AUDIT_ACTIONS.confirm,
    status: "confirmed",
    source,
    consentVersion: pending.consentVersion,
    checkboxText,
    confirmMethod: plan.method,
    policyVersion,
  });
  await revalidateCaptainProfileCaches(userId);
  logger.info("comms.email_notes.confirmed_with_account", { userId });
  if (plan.sendWelcome) {
    try {
      await sendProductNotesWelcomeIfNeeded(userId);
    } catch (error) {
      logger.error("comms.email_notes.welcome_after_verify_failed", {
        userId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return true;
}

export async function confirmPendingNotesForVerifiedEmail(
  email: string,
): Promise<void> {
  const normalized = email.trim().toLowerCase();
  const user = await withServiceDb(async (db) => {
    const [row] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalized))
      .limit(1);
    return row ?? null;
  });
  if (!user) return;
  await confirmPendingNotesOnAccountVerification(user.id);
}

/** True when this address has a pending product-notes tick (verification mail). */
export async function hasPendingProductNotesOptIn(
  email: string,
): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  const user = await withServiceDb(async (db) => {
    const [row] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalized))
      .limit(1);
    return row ?? null;
  });
  if (!user) return false;
  const pending = await withOwnerDb(async (db) => {
    const [row] = await db
      .select({ id: emailConsent.id })
      .from(emailConsent)
      .where(
        and(
          eq(emailConsent.userId, user.id),
          eq(emailConsent.channel, EMAIL_NOTES_CHANNEL),
          eq(emailConsent.status, "pending"),
        ),
      )
      .limit(1);
    return row ?? null;
  });
  return Boolean(pending);
}

export type NotesTokenOutcome = "confirmed" | "already" | "invalid";

export type NotesConfirmPeek = "pending" | "already" | "invalid";

/** Read-only — GET must not complete DOI (safe-link scanners). */
export async function peekNotesConfirmToken(
  token: string,
): Promise<NotesConfirmPeek> {
  if (!isSafeNotesToken(token)) return "invalid";
  const hashed = hashToken(token.trim());
  const now = new Date();

  const row = await withOwnerDb(async (db) => {
    const [found] = await db
      .select({
        status: emailConsent.status,
        expiresAt: emailConsent.confirmTokenExpiresAt,
        emailAtConsent: emailConsent.emailAtConsent,
        userId: emailConsent.userId,
      })
      .from(emailConsent)
      .where(
        and(
          eq(emailConsent.confirmTokenHash, hashed),
          eq(emailConsent.channel, EMAIL_NOTES_CHANNEL),
        ),
      )
      .limit(1);
    return found ?? null;
  });
  if (!row?.userId) return "invalid";
  if (row.status === "confirmed") return "already";
  if (row.status !== "pending") return "invalid";
  if (!row.expiresAt || row.expiresAt.getTime() <= now.getTime()) {
    return "invalid";
  }
  if (await emailAtConsentMismatch(row.userId, row.emailAtConsent)) {
    return "invalid";
  }
  return "pending";
}

async function emailAtConsentMismatch(
  userId: string,
  emailAtConsent: string | null,
): Promise<boolean> {
  if (!emailAtConsent) return false;
  const account = await loadUserEmail(userId);
  if (!account) return true;
  return (
    account.email.trim().toLowerCase() !== emailAtConsent.trim().toLowerCase()
  );
}

export async function confirmNotesByToken(
  token: string,
  ctx: EmailNotesActorContext = {},
): Promise<NotesTokenOutcome> {
  if (!isSafeNotesToken(token)) return "invalid";
  const hashed = hashToken(token.trim());
  const now = new Date();

  const existing = await withOwnerDb(async (db) => {
    const [row] = await db
      .select({
        userId: emailConsent.userId,
        status: emailConsent.status,
        expiresAt: emailConsent.confirmTokenExpiresAt,
        emailAtConsent: emailConsent.emailAtConsent,
        consentVersion: emailConsent.consentVersion,
        source: emailConsent.source,
        locale: emailConsent.locale,
        checkboxText: emailConsent.checkboxText,
        policyVersion: emailConsent.policyVersion,
      })
      .from(emailConsent)
      .where(
        and(
          eq(emailConsent.confirmTokenHash, hashed),
          eq(emailConsent.channel, EMAIL_NOTES_CHANNEL),
        ),
      )
      .limit(1);
    return row ?? null;
  });

  if (!existing?.userId) return "invalid";
  const consentUserId = existing.userId;
  if (existing.status === "confirmed") {
    try {
      await sendProductNotesWelcomeIfNeeded(existing.userId);
    } catch (error) {
      logger.error("comms.email_notes.welcome_after_already_failed", {
        userId: existing.userId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
    return "already";
  }
  if (existing.status !== "pending") return "invalid";
  if (!existing.expiresAt || existing.expiresAt.getTime() <= now.getTime()) {
    return "invalid";
  }
  if (await emailAtConsentMismatch(existing.userId, existing.emailAtConsent)) {
    return "invalid";
  }

  const checkboxText = resolveNotesCheckboxText({
    locale: existing.locale,
    clientText: ctx.clientCheckboxText,
    clientTextKey: ctx.clientTextKey,
    storedText: existing.checkboxText,
  });
  const policyVersion = existing.policyVersion ?? NOTES_PRIVACY_POLICY_VERSION;
  const doiPlan = { method: "doi_mail" as const };
  const stableRaw = notesUnsubscribeTokenForRow(
    existing.userId,
    existing.consentVersion,
  );

  const updated = await withOwnerDb(async (db) => {
    const rows = await db
      .update(emailConsent)
      .set({
        status: "confirmed",
        confirmedAt: now,
        withdrawnAt: null,
        endedAt: null,
        confirmMethod: doiPlan.method,
        checkboxText,
        policyVersion,
        confirmTokenExpiresAt: now,
        unsubscribeTokenHash: stableRaw ? hashToken(stableRaw) : null,
        ipHash: null,
        userAgent: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(emailConsent.userId, consentUserId),
          eq(emailConsent.channel, EMAIL_NOTES_CHANNEL),
          eq(emailConsent.confirmTokenHash, hashed),
          eq(emailConsent.status, "pending"),
        ),
      )
      .returning({ userId: emailConsent.userId });
    return rows[0] ?? null;
  });
  if (!updated) {
    const snap = await getEmailNotesConsent(existing.userId);
    return snap.status === "confirmed" ? "already" : "invalid";
  }

  await recordEmailNotesAudit({
    userId: existing.userId,
    action: EMAIL_NOTES_AUDIT_ACTIONS.confirm,
    status: "confirmed",
    source: isEmailNotesConsentSource(existing.source) ? existing.source : null,
    consentVersion: existing.consentVersion,
    checkboxText,
    confirmMethod: doiPlan.method,
    policyVersion,
  });
  await revalidateCaptainProfileCaches(existing.userId);
  logger.info("comms.email_notes.confirmed", { userId: existing.userId });
  try {
    await sendProductNotesWelcomeIfNeeded(existing.userId);
  } catch (error) {
    logger.error("comms.email_notes.welcome_after_confirm_failed", {
      userId: existing.userId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
  return "confirmed";
}

export type NotesWithdrawOutcome = "withdrawn" | "already" | "invalid";

export async function withdrawNotesByToken(
  token: string,
  _ctx: EmailNotesActorContext = {},
): Promise<NotesWithdrawOutcome> {
  if (!isSafeNotesToken(token)) return "invalid";
  const hashed = hashToken(token.trim());
  const now = new Date();

  const existing = await withOwnerDb(async (db) => {
    const [row] = await db
      .select({
        userId: emailConsent.userId,
        status: emailConsent.status,
        consentVersion: emailConsent.consentVersion,
      })
      .from(emailConsent)
      .where(
        and(
          eq(emailConsent.unsubscribeTokenHash, hashed),
          eq(emailConsent.channel, EMAIL_NOTES_CHANNEL),
        ),
      )
      .limit(1);
    return row ?? null;
  });

  if (!existing?.userId) return "invalid";
  const consentUserId = existing.userId;
  if (existing.status === "withdrawn") return "already";
  if (existing.status !== "pending" && existing.status !== "confirmed") {
    return "invalid";
  }

  const updated = await withOwnerDb(async (db) => {
    const rows = await db
      .update(emailConsent)
      .set({
        status: "withdrawn",
        withdrawnAt: now,
        endedAt: now,
        confirmTokenHash: null,
        confirmTokenExpiresAt: null,
        welcomeSentAt: null,
        ipHash: null,
        userAgent: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(emailConsent.userId, consentUserId),
          eq(emailConsent.channel, EMAIL_NOTES_CHANNEL),
          eq(emailConsent.unsubscribeTokenHash, hashed),
          inArray(emailConsent.status, ["pending", "confirmed"]),
        ),
      )
      .returning({ userId: emailConsent.userId });
    return rows[0] ?? null;
  });
  if (!updated) {
    const snap = await getEmailNotesConsent(consentUserId);
    return snap.status === "withdrawn" ? "already" : "invalid";
  }

  await recordEmailNotesAudit({
    userId: consentUserId,
    action: EMAIL_NOTES_AUDIT_ACTIONS.withdraw,
    status: "withdrawn",
    source: "unsubscribe",
    consentVersion: existing.consentVersion,
  });
  await revalidateCaptainProfileCaches(consentUserId);
  logger.info("comms.email_notes.withdrawn_token", { userId: consentUserId });
  return "withdrawn";
}

export async function withdrawNotesByUser(
  userId: string,
): Promise<EmailNotesConsentSnapshot> {
  const now = new Date();
  const row = await withOwnerDb(async (db) => {
    const updated = await db
      .update(emailConsent)
      .set({
        status: "withdrawn",
        withdrawnAt: now,
        endedAt: now,
        confirmTokenHash: null,
        confirmTokenExpiresAt: null,
        welcomeSentAt: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(emailConsent.userId, userId),
          eq(emailConsent.channel, EMAIL_NOTES_CHANNEL),
          sql`${emailConsent.status} in ('pending', 'confirmed')`,
        ),
      )
      .returning();
    return updated[0] ?? null;
  });

  if (!row) return getEmailNotesConsent(userId);

  await recordEmailNotesAudit({
    userId,
    action: EMAIL_NOTES_AUDIT_ACTIONS.withdraw,
    status: "withdrawn",
    source: "profile",
    consentVersion: row.consentVersion,
  });
  await revalidateCaptainProfileCaches(userId);

  return rowToSnapshot(row);
}

export async function dismissNotesPrompt(
  userId: string,
): Promise<EmailNotesConsentSnapshot> {
  const now = new Date();
  const row = await withOwnerDb(async (db) => {
    await db
      .insert(emailConsent)
      .values({
        userId,
        channel: EMAIL_NOTES_CHANNEL,
        status: "none",
        consentVersion: EMAIL_NOTES_CONSENT_VERSION,
        source: "onboarding",
        promptDismissedAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [emailConsent.userId, emailConsent.channel],
        set: {
          promptDismissedAt: now,
          updatedAt: now,
        },
      });

    const [found] = await db
      .select()
      .from(emailConsent)
      .where(
        and(
          eq(emailConsent.userId, userId),
          eq(emailConsent.channel, EMAIL_NOTES_CHANNEL),
        ),
      )
      .limit(1);
    return found ?? null;
  });

  await recordEmailNotesAudit({
    userId,
    action: EMAIL_NOTES_AUDIT_ACTIONS.dismiss,
    status: rowToSnapshot(row ?? undefined).status,
    source: "onboarding",
    consentVersion: EMAIL_NOTES_CONSENT_VERSION,
  });
  await revalidateCaptainProfileCaches(userId);

  return rowToSnapshot(row ?? undefined);
}

/** Email change invalidates notes consent for the previous address. */
export async function resetNotesConsentOnEmailChange(
  userId: string,
  db?: Parameters<Parameters<typeof withOwnerDb>[0]>[0],
): Promise<void> {
  const now = new Date();
  const apply = async (
    conn: Parameters<Parameters<typeof withOwnerDb>[0]>[0],
  ) => {
    const rows = await conn
      .update(emailConsent)
      .set({
        status: "withdrawn",
        withdrawnAt: now,
        endedAt: now,
        confirmTokenHash: null,
        confirmTokenExpiresAt: null,
        unsubscribeTokenHash: null,
        welcomeSentAt: null,
        source: "email_change",
        updatedAt: now,
      })
      .where(
        and(
          eq(emailConsent.userId, userId),
          eq(emailConsent.channel, EMAIL_NOTES_CHANNEL),
          sql`${emailConsent.status} IN ('pending', 'confirmed')`,
        ),
      )
      .returning({ consentVersion: emailConsent.consentVersion });
    return rows[0] ?? null;
  };
  const updated = db ? await apply(db) : await withOwnerDb(apply);

  if (!updated) return;

  await recordEmailNotesAudit({
    userId,
    action: EMAIL_NOTES_AUDIT_ACTIONS.withdraw,
    status: "withdrawn",
    source: "email_change",
    consentVersion: updated.consentVersion,
  });
  await revalidateCaptainProfileCaches(userId);
}

/** First notes mail after any confirmation — confirmed only, once. */
export async function sendProductNotesWelcomeIfNeeded(
  userId: string,
): Promise<boolean> {
  const account = await loadUserEmail(userId);
  if (!account?.email) return false;

  const row = await withOwnerDb(async (db) => {
    const [found] = await db
      .select({
        status: emailConsent.status,
        locale: emailConsent.locale,
        welcomeSentAt: emailConsent.welcomeSentAt,
      })
      .from(emailConsent)
      .where(
        and(
          eq(emailConsent.userId, userId),
          eq(emailConsent.channel, EMAIL_NOTES_CHANNEL),
        ),
      )
      .limit(1);
    return found ?? null;
  });
  if (!row) return false;
  const status = isEmailNotesConsentStatus(row.status) ? row.status : "none";
  if (!shouldSendNotesWelcome(status, row.welcomeSentAt)) {
    return false;
  }

  const now = new Date();
  const claimed = await withOwnerDb(async (db) => {
    const rows = await db
      .update(emailConsent)
      .set({ welcomeSentAt: now, updatedAt: now })
      .where(
        and(
          eq(emailConsent.userId, userId),
          eq(emailConsent.channel, EMAIL_NOTES_CHANNEL),
          eq(emailConsent.status, "confirmed"),
          sql`${emailConsent.welcomeSentAt} is null`,
        ),
      )
      .returning({
        locale: emailConsent.locale,
        welcomeSentAt: emailConsent.welcomeSentAt,
      });
    return rows[0] ?? null;
  });
  const claimedAt = claimed?.welcomeSentAt ?? null;
  if (!claimed || !claimedAt) return false;

  const origin = notesProductOrigin();
  let sent = false;
  try {
    const links = await issueNotesUnsubscribeUrl(userId, origin);
    sent = links
      ? await sendProductNotesWelcomeEmail({
          email: account.email,
          locale: claimed.locale,
          openUrl: `${origin.replace(/\/$/, "")}/bridge`,
          unsubscribePageUrl: links.pageUrl,
          unsubscribeApiUrl: links.apiUrl,
        })
      : false;
  } catch (error) {
    logger.error("comms.email_notes.welcome_send_failed", {
      userId,
      error: error instanceof Error ? error.message : String(error),
    });
    sent = false;
  }
  if (sent) return true;

  await withOwnerDb(async (db) => {
    await db
      .update(emailConsent)
      .set({ welcomeSentAt: null, updatedAt: new Date() })
      .where(
        and(
          eq(emailConsent.userId, userId),
          eq(emailConsent.channel, EMAIL_NOTES_CHANNEL),
          eq(emailConsent.welcomeSentAt, claimedAt),
        ),
      );
  });
  return false;
}

export { getEmailNotesOpsCounts } from "./email-notes-ops";
export {
  issueNotesUnsubscribeUrl,
  type NotesUnsubPeek,
  type NotesUnsubscribeLinks,
  peekNotesUnsubscribeToken,
  stableNotesUnsubscribeToken,
} from "./email-notes-unsubscribe";
