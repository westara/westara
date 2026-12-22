import "server-only";

import { createHash, randomBytes } from "node:crypto";

import {
  normalizeReferralCode,
  referralAttributionAllowed,
  referralCodeFromBytes,
  referralCsrfTokenFromCookie,
  referralShareMessage,
  referralShareUrl,
  resolveConfiguredMarketingSiteOrigin,
} from "@captain/marketing-shared";
import { and, count, desc, eq, gt, isNull, lt, ne } from "drizzle-orm";

import { isReferralRewardsEnabled } from "@/lib/captain/referral/referral-rewards-flag";
import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { householdMembers, households } from "@/lib/db/domain-schema";
import {
  referralAttributions,
  referralCodes,
  referralOauthPending,
} from "@/lib/db/referral-schema";
import { isSaaS } from "@/lib/deployment/mode";
import { getPrimaryHouseholdForUser } from "@/lib/entitlements/household";
import { logger } from "@/lib/logger";

const PENDING_MS = 15 * 60_000;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const CSRF_COOKIE_NAMES = [
  "__Host-next-auth.csrf-token",
  "__Secure-next-auth.csrf-token",
  "next-auth.csrf-token",
] as const;

export type ReferralShareSnapshot = {
  code: string;
  disabled: boolean;
  count: number;
  shareUrl: string | null;
  shareText: string | null;
  shareSubject: string | null;
  canManage: boolean;
};

function marketingOrigin(): string {
  return (
    resolveConfiguredMarketingSiteOrigin(process.env.MARKETING_SITE_URL) ??
    resolveConfiguredMarketingSiteOrigin(
      process.env.NEXT_PUBLIC_MARKETING_SITE_URL,
    ) ??
    "https://westara.io"
  );
}

function freshCode(): string {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const code = referralCodeFromBytes(randomBytes(32));
    if (code) return code;
  }
  throw new Error("referral code entropy exhausted");
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "23505"
  );
}

async function signupCount(householdId: string): Promise<number> {
  return withServiceDb(async (db) => {
    const [row] = await db
      .select({ n: count() })
      .from(referralAttributions)
      .where(eq(referralAttributions.referrerHouseholdId, householdId));
    return Number(row?.n ?? 0);
  });
}

function snapshot(input: {
  code: string;
  disabledAt: Date | null;
  count: number;
  canManage: boolean;
  locale: string;
  rewardsEnabled: boolean;
}): ReferralShareSnapshot {
  const disabled = input.disabledAt != null;
  const shareUrl = disabled
    ? null
    : referralShareUrl(marketingOrigin(), input.code);
  const message =
    shareUrl == null
      ? null
      : referralShareMessage(input.locale, shareUrl, input.rewardsEnabled);
  return {
    code: input.code,
    disabled,
    count: input.count,
    shareUrl,
    shareText: message?.text ?? null,
    shareSubject: message?.subject ?? null,
    canManage: input.canManage,
  };
}

export async function readReferralShare(
  userId: string,
  locale: string,
): Promise<ReferralShareSnapshot | null> {
  if (!isSaaS()) return null;
  const household = await getPrimaryHouseholdForUser(userId);
  if (!household) return null;
  const canManage = household.role === "owner" || household.role === "admin";
  const row = await withServiceDb(async (db) => {
    const [existing] = await db
      .select()
      .from(referralCodes)
      .where(eq(referralCodes.householdId, household.id))
      .limit(1);
    if (existing) return existing;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        const [created] = await db
          .insert(referralCodes)
          .values({ householdId: household.id, code: freshCode() })
          .returning();
        if (created) return created;
      } catch (error) {
        if (!isUniqueViolation(error) || attempt === 4) throw error;
        const [again] = await db
          .select()
          .from(referralCodes)
          .where(eq(referralCodes.householdId, household.id))
          .limit(1);
        if (again) return again;
      }
    }
    return null;
  });
  if (!row) return null;
  const [total, rewardsEnabled] = await Promise.all([
    signupCount(household.id),
    isReferralRewardsEnabled(),
  ]);
  return snapshot({
    code: row.code,
    disabledAt: row.disabledAt,
    count: total,
    canManage,
    locale,
    rewardsEnabled,
  });
}

export async function mutateReferralShare(
  userId: string,
  locale: string,
  action: "regenerate" | "disable" | "enable",
): Promise<ReferralShareSnapshot | null> {
  if (!isSaaS()) return null;
  const household = await getPrimaryHouseholdForUser(userId);
  if (!household) return null;
  if (household.role !== "owner" && household.role !== "admin") return null;
  await withServiceDb(async (db) => {
    if (action === "disable") {
      await db
        .update(referralCodes)
        .set({ disabledAt: new Date() })
        .where(eq(referralCodes.householdId, household.id));
      return;
    }
    if (action === "enable") {
      await db
        .update(referralCodes)
        .set({ disabledAt: null })
        .where(eq(referralCodes.householdId, household.id));
      return;
    }
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        await db
          .update(referralCodes)
          .set({ code: freshCode(), disabledAt: null, createdAt: new Date() })
          .where(eq(referralCodes.householdId, household.id));
        return;
      } catch (error) {
        if (!isUniqueViolation(error) || attempt === 4) throw error;
      }
    }
  });
  return readReferralShare(userId, locale);
}

export async function createReferralOauthPending(
  rawCode: string,
): Promise<string | null> {
  const code = normalizeReferralCode(rawCode);
  if (!code || !isSaaS()) return null;
  return withServiceDb(async (db) => {
    const now = new Date();
    await db
      .delete(referralOauthPending)
      .where(lt(referralOauthPending.expiresAt, now));
    const [row] = await db
      .insert(referralOauthPending)
      .values({ code, expiresAt: new Date(now.getTime() + PENDING_MS) })
      .returning({ id: referralOauthPending.id });
    return row?.id ?? null;
  });
}

/** One CSRF hash keeps one ticket. No ticket, or a new one, drops the rest. */
export async function bindReferralOauthTicket(
  ticket: string | null,
  csrfToken: string,
): Promise<void> {
  if (csrfToken.trim().length < 8) return;
  const csrfHash = createHash("sha256").update(csrfToken).digest("hex");
  const ticketId = ticket && UUID_RE.test(ticket) ? ticket : null;
  await withServiceDb(async (db) => {
    await db
      .delete(referralOauthPending)
      .where(
        ticketId
          ? and(
              eq(referralOauthPending.csrfHash, csrfHash),
              ne(referralOauthPending.id, ticketId),
            )
          : eq(referralOauthPending.csrfHash, csrfHash),
      );
    if (!ticketId) return;
    await db
      .update(referralOauthPending)
      .set({ csrfHash })
      .where(
        and(
          eq(referralOauthPending.id, ticketId),
          isNull(referralOauthPending.csrfHash),
          gt(referralOauthPending.expiresAt, new Date()),
        ),
      );
  });
}

async function takeReferralOauthPending(
  csrfToken: string,
): Promise<string | null> {
  if (csrfToken.trim().length < 8) return null;
  const csrfHash = createHash("sha256").update(csrfToken).digest("hex");
  return withServiceDb(async (db) => {
    const [row] = await db
      .select({ code: referralOauthPending.code })
      .from(referralOauthPending)
      .where(
        and(
          eq(referralOauthPending.csrfHash, csrfHash),
          gt(referralOauthPending.expiresAt, new Date()),
        ),
      )
      .orderBy(desc(referralOauthPending.createdAt))
      .limit(1);
    await db
      .delete(referralOauthPending)
      .where(eq(referralOauthPending.csrfHash, csrfHash));
    return row?.code ?? null;
  });
}

export async function attributeReferralSignup(
  userId: string,
  rawCode: string,
): Promise<void> {
  const code = normalizeReferralCode(rawCode);
  if (!code || !isSaaS()) return;
  try {
    const household = await getPrimaryHouseholdForUser(userId);
    if (!household) return;
    await withServiceDb(async (db) => {
      const [link] = await db
        .select()
        .from(referralCodes)
        .where(
          and(eq(referralCodes.code, code), isNull(referralCodes.disabledAt)),
        )
        .limit(1);
      if (!link) return;
      const [referred] = await db
        .select({ email: users.email })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      const memberEmails = await db
        .select({ email: users.email })
        .from(householdMembers)
        .innerJoin(users, eq(users.id, householdMembers.userId))
        .where(eq(householdMembers.householdId, link.householdId));
      const [owner] = await db
        .select({ email: users.email })
        .from(households)
        .innerJoin(users, eq(users.id, households.ownerId))
        .where(eq(households.id, link.householdId))
        .limit(1);
      const allowed = referralAttributionAllowed({
        referrerHouseholdId: link.householdId,
        referredHouseholdId: household.id,
        referrerEmails: [
          ...memberEmails.map((row) => row.email),
          owner?.email ?? "",
        ],
        referredEmail: referred?.email,
      });
      if (!allowed) return;
      await db
        .insert(referralAttributions)
        .values({
          codeId: link.id,
          referrerHouseholdId: link.householdId,
          referredHouseholdId: household.id,
        })
        .onConflictDoNothing({
          target: referralAttributions.referredHouseholdId,
        });
    });
  } catch (error) {
    logger.error("referral.attribute_failed", {
      message: error instanceof Error ? error.message : "failed",
    });
  }
}

export async function attributeReferralFromAuthCookies(
  userId: string,
): Promise<void> {
  const { cookies } = await import("next/headers");
  const store = await cookies();
  let token: string | null = null;
  for (const name of CSRF_COOKIE_NAMES) {
    token = referralCsrfTokenFromCookie(store.get(name)?.value);
    if (token) break;
  }
  if (!token) return;
  const code = await takeReferralOauthPending(token);
  if (!code) return;
  await attributeReferralSignup(userId, code);
}
