import "server-only";

import { and, eq, gt, gte, isNull, sql } from "drizzle-orm";

import {
  type CancellationHouseholdMatch,
  type CancellationKind,
  type CancellationPlan,
  type CancellationTiming,
  normalizeCancellationEmail,
} from "@/lib/billing/contract-cancellation-shared";
import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import {
  cancellationConfirmTokens,
  contractCancellations,
} from "@/lib/db/billing-schema";
import { households } from "@/lib/db/domain-schema";
import { householdBilling } from "@/lib/db/entitlements-schema";
import type { CaptainLocale } from "@/lib/i18n/config";
import { isCaptainLocale } from "@/lib/i18n/config";

const HOUR_MS = 60 * 60 * 1000;

export async function countRecentCancellations(
  email: string,
  ipHash: string | null,
  now: Date,
): Promise<{ email: number; ip: number }> {
  if (
    process.env.E2E_SKIP_RATE_LIMITS === "true" ||
    process.env.NODE_ENV === "development"
  ) {
    return { email: 0, ip: 0 };
  }
  const since = new Date(now.getTime() - HOUR_MS);
  return withServiceDb(async (db) => {
    const [emailRow] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(contractCancellations)
      .where(
        and(
          eq(contractCancellations.accountEmail, email),
          gte(contractCancellations.createdAt, since),
        ),
      );
    const [ipRow] = ipHash
      ? await db
          .select({ n: sql<number>`count(*)::int` })
          .from(contractCancellations)
          .where(
            and(
              eq(contractCancellations.ipHash, ipHash),
              gte(contractCancellations.createdAt, since),
            ),
          )
      : [{ n: 0 }];
    return { email: emailRow?.n ?? 0, ip: ipRow?.n ?? 0 };
  });
}

export async function findCancellationOwners(
  email: string,
): Promise<CancellationHouseholdMatch[]> {
  const rows = await withServiceDb(async (db) =>
    db
      .select({
        householdId: households.id,
        userId: users.id,
        accountEmail: users.email,
        paymentMethod: householdBilling.paymentMethod,
        stripeSubscriptionId: householdBilling.stripeSubscriptionId,
        stripeSubscriptionIdSandbox:
          householdBilling.stripeSubscriptionIdSandbox,
        subscriptionStatus: householdBilling.subscriptionStatus,
        periodEnd: householdBilling.currentPeriodEnd,
      })
      .from(users)
      .innerJoin(households, eq(households.ownerId, users.id))
      .leftJoin(
        householdBilling,
        eq(householdBilling.householdId, households.id),
      )
      .where(sql`lower(${users.email}) = ${email}`),
  );
  return rows.flatMap((row) => {
    const accountEmail = normalizeCancellationEmail(row.accountEmail ?? "");
    if (!accountEmail) return [];
    return [
      {
        householdId: row.householdId,
        userId: row.userId,
        accountEmail,
        paymentMethod:
          row.paymentMethod === "stripe" || row.paymentMethod === "btcpay"
            ? row.paymentMethod
            : null,
        stripeSubscriptionId: row.stripeSubscriptionId,
        stripeSubscriptionIdSandbox: row.stripeSubscriptionIdSandbox,
        subscriptionStatus: row.subscriptionStatus,
        periodEnd: row.periodEnd,
        cancelAtPeriodEnd: false,
      },
    ];
  });
}

export async function loadUserEmail(userId: string): Promise<string | null> {
  const [row] = await withServiceDb(async (db) =>
    db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1),
  );
  const email = row?.email?.trim();
  return email ? normalizeCancellationEmail(email) : null;
}

export type StoredCancellation = {
  id: string;
  locale: CaptainLocale;
  kind: CancellationKind;
  reason: string | null;
  accountName: string;
  accountEmail: string;
  confirmationEmail: string;
  plan: CancellationPlan;
  timing: CancellationTiming;
  requestedEndOn: string | null;
  userId: string | null;
  stripeSubscriptionId: string | null;
  status: string;
};

export async function insertContractCancellation(values: {
  locale: string;
  kind: string;
  reason: string | null;
  accountName: string;
  accountEmail: string;
  confirmationEmail: string;
  planChoice: string;
  timing: string;
  requestedEndOn: string | null;
  householdId: string | null;
  userId: string | null;
  stripeSubscriptionId: string | null;
  contractEndAt: Date | null;
  endDateKnown: boolean;
  status: string;
  ipHash: string | null;
  createdAt: Date;
}): Promise<{ id: string }> {
  const [row] = await withServiceDb(async (db) =>
    db
      .insert(contractCancellations)
      .values(values)
      .returning({ id: contractCancellations.id }),
  );
  if (!row) throw new Error("CANCEL_STORE_FAILED");
  return row;
}

export async function markCancellationEmailed(
  id: string,
  at: Date,
): Promise<void> {
  await withServiceDb(async (db) =>
    db
      .update(contractCancellations)
      .set({ confirmationSentAt: at })
      .where(eq(contractCancellations.id, id)),
  );
}

export async function insertCancellationConfirmToken(input: {
  cancellationId: string;
  tokenHash: string;
  expiresAt: Date;
  createdAt: Date;
}): Promise<void> {
  await withServiceDb(async (db) => {
    await db.insert(cancellationConfirmTokens).values({
      cancellationId: input.cancellationId,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
      createdAt: input.createdAt,
    });
  });
}

/**
 * One winner. A second click matches no row because used_at is already set.
 */
export async function claimCancellationConfirmToken(
  tokenHash: string,
  now: Date,
): Promise<{ cancellationId: string } | null> {
  const [row] = await withServiceDb(async (db) =>
    db
      .update(cancellationConfirmTokens)
      .set({ usedAt: now })
      .where(
        and(
          eq(cancellationConfirmTokens.tokenHash, tokenHash),
          isNull(cancellationConfirmTokens.usedAt),
          gt(cancellationConfirmTokens.expiresAt, now),
        ),
      )
      .returning({
        cancellationId: cancellationConfirmTokens.cancellationId,
      }),
  );
  return row ?? null;
}

/** Puts a claimed link back when Stripe did not apply it. */
export async function releaseCancellationConfirmToken(
  tokenHash: string,
): Promise<void> {
  await withServiceDb(async (db) => {
    await db
      .update(cancellationConfirmTokens)
      .set({ usedAt: null })
      .where(eq(cancellationConfirmTokens.tokenHash, tokenHash));
  });
}

export async function peekCancellationConfirmToken(
  tokenHash: string,
  now: Date,
): Promise<"pending" | "already" | "invalid"> {
  const [row] = await withServiceDb(async (db) =>
    db
      .select({
        usedAt: cancellationConfirmTokens.usedAt,
        expiresAt: cancellationConfirmTokens.expiresAt,
      })
      .from(cancellationConfirmTokens)
      .where(eq(cancellationConfirmTokens.tokenHash, tokenHash))
      .limit(1),
  );
  if (!row) return "invalid";
  if (row.usedAt) return "already";
  if (row.expiresAt.getTime() <= now.getTime()) return "invalid";
  return "pending";
}

export async function loadContractCancellation(
  id: string,
): Promise<StoredCancellation | null> {
  const [row] = await withServiceDb(async (db) =>
    db
      .select({
        id: contractCancellations.id,
        locale: contractCancellations.locale,
        kind: contractCancellations.kind,
        reason: contractCancellations.reason,
        accountName: contractCancellations.accountName,
        accountEmail: contractCancellations.accountEmail,
        confirmationEmail: contractCancellations.confirmationEmail,
        planChoice: contractCancellations.planChoice,
        timing: contractCancellations.timing,
        requestedEndOn: contractCancellations.requestedEndOn,
        userId: contractCancellations.userId,
        stripeSubscriptionId: contractCancellations.stripeSubscriptionId,
        status: contractCancellations.status,
      })
      .from(contractCancellations)
      .where(eq(contractCancellations.id, id))
      .limit(1),
  );
  if (!row || !isCaptainLocale(row.locale)) return null;
  const kind =
    row.kind === "ordinary" || row.kind === "extraordinary" ? row.kind : null;
  const plan =
    row.planChoice === "solo" || row.planChoice === "family"
      ? row.planChoice
      : null;
  const timing =
    row.timing === "next_possible" || row.timing === "date" ? row.timing : null;
  if (!kind || !plan || !timing) return null;
  const requestedEndOn =
    typeof row.requestedEndOn === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(row.requestedEndOn)
      ? row.requestedEndOn
      : null;
  if (timing === "date" && !requestedEndOn) return null;
  return {
    id: row.id,
    locale: row.locale,
    kind,
    reason: row.reason,
    accountName: row.accountName,
    accountEmail: normalizeCancellationEmail(row.accountEmail),
    confirmationEmail: normalizeCancellationEmail(row.confirmationEmail),
    plan,
    timing,
    requestedEndOn: timing === "date" ? requestedEndOn : null,
    userId: row.userId,
    stripeSubscriptionId: row.stripeSubscriptionId,
    status: row.status,
  };
}

export async function saveCancellationStripeResult(input: {
  id: string;
  status: string;
  contractEndAt: Date | null;
  endDateKnown: boolean;
  stripeSubscriptionId: string | null;
}): Promise<void> {
  await withServiceDb(async (db) => {
    await db
      .update(contractCancellations)
      .set({
        status: input.status,
        contractEndAt: input.contractEndAt,
        endDateKnown: input.endDateKnown,
        stripeSubscriptionId: input.stripeSubscriptionId,
      })
      .where(eq(contractCancellations.id, input.id));
  });
}
