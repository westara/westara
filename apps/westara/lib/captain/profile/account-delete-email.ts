import "server-only";

import { and, eq, inArray, ne } from "drizzle-orm";

import {
  resolvePublicEmailAssetOrigin,
  shouldBypassOutboundEmailForE2e,
} from "@/lib/auth/email-provider-shared";
import {
  type AccountDeleteEmailKind,
  type AccountDeleteEmailLocale,
  accountDeleteCtaUrl,
  buildAccountDeleteEmail,
  resolveAccountDeleteEmailLocale,
} from "@/lib/captain/profile/account-delete-email-shared";
import { getUserLocale } from "@/lib/captain/profile/user-settings";
import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { householdMembers, households } from "@/lib/db/domain-schema";
import { resolveRegistrationEnabled } from "@/lib/deployment/registration";
import { resolveEmailLegalFooter } from "@/lib/email/email-legal-footer";
import {
  isResendConfigured,
  sendCaptainEmail,
} from "@/lib/email/resend-client";
import { logger } from "@/lib/logger";
import { resolveLegalMarketingOrigin } from "@/lib/ops/legal-posture";

export type AccountDeleteMailMember = {
  userId: string;
  email: string;
  locale: AccountDeleteEmailLocale;
};

export type AccountDeleteMailHousehold = {
  householdId: string;
  householdName: string;
  members: AccountDeleteMailMember[];
};

export type AccountDeleteMailContext = {
  ownerUserId: string;
  ownerEmail: string;
  ownerLocale: AccountDeleteEmailLocale;
  households: AccountDeleteMailHousehold[];
  deletedAt: Date;
};

function productOrigin(): string {
  return resolvePublicEmailAssetOrigin({
    nextAuthUrl: process.env.NEXTAUTH_URL,
    authUrl: process.env.AUTH_URL,
  });
}

function shouldBypassAccountDeleteMail(to: string): boolean {
  if (shouldBypassOutboundEmailForE2e(to)) return true;
  if (process.env.NODE_ENV !== "test") return false;
  const at = to.lastIndexOf("@");
  const domain = at >= 0 ? to.slice(at + 1) : "";
  return domain === "example.com" || domain === "example.org";
}

async function localeForUser(
  userId: string,
): Promise<AccountDeleteEmailLocale> {
  try {
    return resolveAccountDeleteEmailLocale(await getUserLocale(userId));
  } catch {
    return "en";
  }
}

async function loadMembersForHouseholds(
  householdIds: string[],
  ownerUserId: string,
): Promise<Map<string, AccountDeleteMailMember[]>> {
  const byHousehold = new Map<string, AccountDeleteMailMember[]>();
  if (householdIds.length === 0) return byHousehold;

  const rows = await withServiceDb(async (db) =>
    db
      .select({
        householdId: householdMembers.householdId,
        userId: householdMembers.userId,
        email: users.email,
      })
      .from(householdMembers)
      .innerJoin(users, eq(householdMembers.userId, users.id))
      .where(
        and(
          inArray(householdMembers.householdId, householdIds),
          ne(householdMembers.userId, ownerUserId),
        ),
      ),
  );

  const localeByUser = new Map<string, AccountDeleteEmailLocale>();
  for (const row of rows) {
    if (!localeByUser.has(row.userId)) {
      localeByUser.set(row.userId, await localeForUser(row.userId));
    }
    const list = byHousehold.get(row.householdId) ?? [];
    list.push({
      userId: row.userId,
      email: row.email,
      locale: localeByUser.get(row.userId) ?? "en",
    });
    byHousehold.set(row.householdId, list);
  }
  return byHousehold;
}

export async function captureAccountDeleteMailContext(input: {
  ownerUserId: string;
  ownerEmail: string;
  householdIds?: string[];
}): Promise<AccountDeleteMailContext> {
  const ownerLocale = await localeForUser(input.ownerUserId);

  const householdRows = await withServiceDb(async (db) => {
    if (input.householdIds && input.householdIds.length === 0) {
      return [];
    }
    if (input.householdIds) {
      return db
        .select({ id: households.id, name: households.name })
        .from(households)
        .where(inArray(households.id, input.householdIds));
    }
    return db
      .select({ id: households.id, name: households.name })
      .from(households)
      .where(eq(households.ownerId, input.ownerUserId));
  });

  const members = await loadMembersForHouseholds(
    householdRows.map((row) => row.id),
    input.ownerUserId,
  );

  return {
    ownerUserId: input.ownerUserId,
    ownerEmail: input.ownerEmail,
    ownerLocale,
    households: householdRows.map((row) => ({
      householdId: row.id,
      householdName: row.name,
      members: members.get(row.id) ?? [],
    })),
    deletedAt: new Date(),
  };
}

export async function sendAccountDeleteEmail(input: {
  to: string;
  kind: AccountDeleteEmailKind;
  locale: AccountDeleteEmailLocale;
  email: string;
  deletedAt: Date;
  householdName?: string | null;
}): Promise<boolean> {
  const to = input.to.trim().toLowerCase();
  if (!to.includes("@")) return false;

  if (shouldBypassAccountDeleteMail(to)) {
    logger.info("account_delete.mail.test_bypass", {
      kind: input.kind,
      to,
    });
    return true;
  }

  const registrationEnabled = await resolveRegistrationEnabled();
  const origin = productOrigin();
  const ctaUrl = accountDeleteCtaUrl({
    kind: input.kind,
    productOrigin: origin,
    marketingOrigin: resolveLegalMarketingOrigin(),
    registrationEnabled,
  });

  if (process.env.NODE_ENV === "development") {
    logger.debug("account_delete.mail.dev", {
      kind: input.kind,
      to,
      ctaUrl,
    });
  }

  if (!isResendConfigured()) {
    logger.warn("account_delete.mail.unconfigured", {
      kind: input.kind,
      to,
    });
    return false;
  }

  const footer = await resolveEmailLegalFooter({ locale: input.locale });
  const mail = buildAccountDeleteEmail({
    kind: input.kind,
    locale: input.locale,
    email: input.email,
    deletedAt: input.deletedAt,
    householdName: input.householdName,
    ctaUrl,
    assetOrigin: origin,
    registrationEnabled,
    legalFooterHtml: footer.html,
    legalFooterText: footer.text,
  });

  const result = await sendCaptainEmail({
    to,
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
  });

  if (!result.ok) {
    logger.warn("account_delete.mail.send_failed", {
      kind: input.kind,
      to,
      error: result.error,
    });
    return false;
  }

  logger.info("account_delete.mail.sent", { kind: input.kind, to });
  return true;
}

async function sendMemberHouseholdNotices(
  context: AccountDeleteMailContext,
): Promise<void> {
  const jobs = context.households.flatMap((household) =>
    household.members.map((member) =>
      sendAccountDeleteEmail({
        to: member.email,
        kind: "member_household",
        locale: member.locale,
        email: member.email,
        deletedAt: context.deletedAt,
        householdName: household.householdName,
      }).catch((error) => {
        logger.warn("account_delete.mail.member_failed", {
          householdId: household.householdId,
          message: error instanceof Error ? error.message : String(error),
        });
      }),
    ),
  );
  await Promise.allSettled(jobs);
}

/**
 * Best-effort receipts after a completed wipe. Never throws — deletion already
 * committed. Capture {@link captureAccountDeleteMailContext} before purge.
 */
export async function notifyAccountDeleted(input: {
  context: AccountDeleteMailContext;
  ownerKind: Extract<
    AccountDeleteEmailKind,
    "self_account" | "ops_account" | "self_household" | "ops_household"
  >;
  householdName?: string | null;
}): Promise<void> {
  const soleHousehold =
    input.householdName ??
    (input.context.households.length === 1
      ? input.context.households[0]?.householdName
      : null);
  await Promise.allSettled([
    sendAccountDeleteEmail({
      to: input.context.ownerEmail,
      kind: input.ownerKind,
      locale: input.context.ownerLocale,
      email: input.context.ownerEmail,
      deletedAt: input.context.deletedAt,
      householdName: soleHousehold,
    }).catch((error) => {
      logger.warn("account_delete.mail.owner_failed", {
        kind: input.ownerKind,
        message: error instanceof Error ? error.message : String(error),
      });
    }),
    sendMemberHouseholdNotices(input.context),
  ]);
}

export async function safeCaptureAccountDeleteMailContext(input: {
  ownerUserId: string;
  ownerEmail: string;
  householdIds?: string[];
}): Promise<AccountDeleteMailContext> {
  try {
    return await captureAccountDeleteMailContext(input);
  } catch (error) {
    logger.warn("account_delete.mail.snapshot_failed", {
      ownerUserId: input.ownerUserId,
      message: error instanceof Error ? error.message : String(error),
    });
    return {
      ownerUserId: input.ownerUserId,
      ownerEmail: input.ownerEmail,
      ownerLocale: "en",
      households: [],
      deletedAt: new Date(),
    };
  }
}

/** Fire-and-forget after the wipe commits so the HTTP handler can return. */
export function safeNotifyAccountDeleted(
  input: Parameters<typeof notifyAccountDeleted>[0],
): void {
  void notifyAccountDeleted(input).catch((error) => {
    logger.warn("account_delete.mail.notify_failed", {
      message: error instanceof Error ? error.message : String(error),
    });
  });
}
