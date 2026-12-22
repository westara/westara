import "server-only";

import {
  and,
  count,
  desc,
  eq,
  gt,
  ilike,
  inArray,
  isNull,
  max,
  or,
  sql,
} from "drizzle-orm";

import { getBtcpayBaseUrl, getStripeSecretKey } from "@/lib/billing/config";
import { stripeIdMode } from "@/lib/billing/stripe-client";
import { resolveStripeAccountMode } from "@/lib/billing/stripe-mode";
import { stripeIdForMode } from "@/lib/billing/stripe-mode-ids";
import {
  EMAIL_NOTES_CHANNEL,
  isEmailNotesConsentStatus,
  resolveEmailNotesOpsDisplayState,
} from "@/lib/captain/comms/email-notes-consent-shared";
import { withServiceDb } from "@/lib/db";
import { profiles, users } from "@/lib/db/auth-schema";
import { householdBilling } from "@/lib/db/entitlements-schema";
import {
  auditLog,
  billingBtcpayInvoices,
  emailConsent,
  householdInvites,
  householdMembers,
  households,
} from "@/lib/db/schema";
import { buildBtcpayInvoiceUrl } from "@/lib/ops/billing-integration-shared";
import {
  DEMO_TENANT_EMAIL_PATTERN,
  FIXTURE_TENANT_EMAIL_PATTERN,
} from "@/lib/ops/fixture-tenant-shared";
import { readHouseholdAiAuto } from "@/lib/ops/household-ai-auto";
import {
  buildStripeCustomerDashboardUrl,
  buildStripeSubscriptionDashboardUrl,
  isStripeTestModeFromSecretKey,
  resolvePrimaryStripeDashboardUrl,
} from "@/lib/ops/stripe-links-shared";
import type {
  OpsTenantDetail,
  OpsTenantSummary,
} from "@/lib/ops/tenant-search-shared";
import { getOpsTenantSupportContext } from "@/lib/ops/tenant-support-context";

const SEARCH_LIMIT = 50;

/**
 * SQL: owner is not a disposable fixture and not a demo-…@example.com login.
 * Browse excludes these so leftovers and demo households never fill Ops Tenants.
 * Explicit search still matches them (support / purge verification).
 * Pattern SSOT: {@link FIXTURE_TENANT_EMAIL_PATTERN} and {@link DEMO_TENANT_EMAIL_PATTERN}.
 * The shared E2E captain stays visible.
 */
function nonFixtureOwnerEmailSql() {
  // Bound parameters — patterns are shared constants, not user input.
  return sql`NOT (lower(${users.email}) ~ ${FIXTURE_TENANT_EMAIL_PATTERN}) AND NOT (lower(${users.email}) ~ ${DEMO_TENANT_EMAIL_PATTERN})`;
}

function escapeIlikePattern(q: string): string {
  return `%${q.replace(/%/g, "\\%").replace(/_/g, "\\_")}%`;
}

function stripeTestMode(): boolean {
  return isStripeTestModeFromSecretKey(getStripeSecretKey());
}

function stripeUrlForCustomer(stripeCustomerId: string | null): string | null {
  if (!stripeCustomerId) return null;
  return buildStripeCustomerDashboardUrl(stripeCustomerId, stripeTestMode());
}

function stripeUrlForSubscription(
  stripeSubscriptionId: string | null,
): string | null {
  if (!stripeSubscriptionId) return null;
  return buildStripeSubscriptionDashboardUrl(
    stripeSubscriptionId,
    stripeTestMode(),
  );
}

const tenantSelect = {
  householdId: households.id,
  householdName: households.name,
  ownerUserId: households.ownerId,
  ownerEmail: users.email,
  planId: householdBilling.planId,
  billingMode: householdBilling.billingMode,
  subscriptionStatus: householdBilling.subscriptionStatus,
  paymentMethod: householdBilling.paymentMethod,
  currentPeriodEnd: householdBilling.currentPeriodEnd,
  btcpayInvoiceId: householdBilling.btcpayInvoiceId,
  stripeCustomerId: householdBilling.stripeCustomerId,
  stripeSubscriptionId: householdBilling.stripeSubscriptionId,
  stripeCustomerIdSandbox: householdBilling.stripeCustomerIdSandbox,
  stripeSubscriptionIdSandbox: householdBilling.stripeSubscriptionIdSandbox,
  onboardingCompletedAt: profiles.onboardingCompletedAt,
  householdCreatedAt: households.createdAt,
} as const;

/**
 * Cross-tenant household lookup for support — metadata only.
 * Empty query returns the most recently created households (browse).
 * Bypasses RLS via service connection; never selects holdings, budget, or logbook.
 */
export async function searchOpsTenants(
  query: string,
): Promise<OpsTenantSummary[]> {
  await resolveStripeAccountMode();
  const q = query.trim();
  const pattern = q ? escapeIlikePattern(q) : null;

  return withServiceDb(async (db) => {
    const baseQuery = db
      .select(tenantSelect)
      .from(households)
      .innerJoin(users, eq(households.ownerId, users.id))
      .innerJoin(profiles, eq(profiles.id, users.id))
      .leftJoin(
        householdBilling,
        eq(householdBilling.householdId, households.id),
      );

    let rows: Awaited<ReturnType<typeof baseQuery.limit>>;

    if (!pattern) {
      // Browse: recent real households (fixtures hidden — purge with
      // `pnpm db:clear-fixture-tenants`; search still finds vitest-/e2e-*).
      rows = await baseQuery
        .where(nonFixtureOwnerEmailSql())
        .orderBy(desc(households.createdAt))
        .limit(SEARCH_LIMIT);
    } else {
      const baseRows = await baseQuery
        .where(
          (() => {
            const clauses = [
              ilike(users.email, pattern),
              ilike(households.name, pattern),
            ];
            if (
              /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
                q,
              )
            ) {
              clauses.push(eq(households.id, q));
              clauses.push(eq(users.id, q));
            }
            if (q.startsWith("cus_")) {
              clauses.push(eq(householdBilling.stripeCustomerId, q));
              clauses.push(eq(householdBilling.stripeCustomerIdSandbox, q));
            }
            if (q.startsWith("sub_")) {
              clauses.push(eq(householdBilling.stripeSubscriptionId, q));
              clauses.push(eq(householdBilling.stripeSubscriptionIdSandbox, q));
            }
            // BTCPay invoice ids are opaque strings — match household denorm or attempts.
            if (
              q.length >= 8 &&
              !q.includes("@") &&
              !q.startsWith("cus_") &&
              !q.startsWith("sub_")
            ) {
              clauses.push(eq(householdBilling.btcpayInvoiceId, q));
            }
            return or(...clauses);
          })(),
        )
        .limit(SEARCH_LIMIT);

      rows = baseRows;
      // Fallback: exact match on payment attempt invoice id (not denormed on billing yet).
      if (
        rows.length === 0 &&
        q.length >= 8 &&
        !q.includes("@") &&
        !q.startsWith("cus_") &&
        !q.startsWith("sub_")
      ) {
        const [attempt] = await db
          .select({ householdId: billingBtcpayInvoices.householdId })
          .from(billingBtcpayInvoices)
          .where(eq(billingBtcpayInvoices.btcpayInvoiceId, q))
          .limit(1);
        if (attempt) {
          rows = await db
            .select(tenantSelect)
            .from(households)
            .innerJoin(users, eq(households.ownerId, users.id))
            .innerJoin(profiles, eq(profiles.id, users.id))
            .leftJoin(
              householdBilling,
              eq(householdBilling.householdId, households.id),
            )
            .where(eq(households.id, attempt.householdId))
            .limit(1);
        }
      }
    }

    if (rows.length === 0) return [];

    const householdIds = rows.map((row) => row.householdId);
    const ownerIds = [...new Set(rows.map((row) => row.ownerUserId))];

    const [memberCounts, inviteCounts, lastActivityRows, notesConsentRows] =
      await Promise.all([
        db
          .select({
            householdId: householdMembers.householdId,
            memberCount: count(),
          })
          .from(householdMembers)
          .where(inArray(householdMembers.householdId, householdIds))
          .groupBy(householdMembers.householdId),
        db
          .select({
            householdId: householdInvites.householdId,
            pendingCount: count(),
          })
          .from(householdInvites)
          .where(
            and(
              inArray(householdInvites.householdId, householdIds),
              isNull(householdInvites.acceptedAt),
              isNull(householdInvites.revokedAt),
              gt(householdInvites.expiresAt, sql`now()`),
            ),
          )
          .groupBy(householdInvites.householdId),
        db
          .select({
            householdId: householdMembers.householdId,
            lastActivityAt: max(auditLog.createdAt),
          })
          .from(householdMembers)
          .innerJoin(auditLog, eq(auditLog.userId, householdMembers.userId))
          .where(inArray(householdMembers.householdId, householdIds))
          .groupBy(householdMembers.householdId),
        db
          .select({
            userId: emailConsent.userId,
            status: emailConsent.status,
            promptDismissedAt: emailConsent.promptDismissedAt,
          })
          .from(emailConsent)
          .where(
            and(
              inArray(emailConsent.userId, ownerIds),
              eq(emailConsent.channel, EMAIL_NOTES_CHANNEL),
            ),
          ),
      ]);

    const membersByHousehold = new Map(
      memberCounts.map((row) => [row.householdId, Number(row.memberCount)]),
    );
    const invitesByHousehold = new Map(
      inviteCounts.map((row) => [row.householdId, Number(row.pendingCount)]),
    );
    const activityByHousehold = new Map(
      lastActivityRows.map((row) => [
        row.householdId,
        row.lastActivityAt?.toISOString() ?? null,
      ]),
    );
    const notesByOwner = new Map(
      notesConsentRows.map((row) => [
        row.userId,
        resolveEmailNotesOpsDisplayState({
          status: isEmailNotesConsentStatus(row.status) ? row.status : "none",
          promptDismissed: Boolean(row.promptDismissedAt),
        }),
      ]),
    );

    const btcpayBase = getBtcpayBaseUrl();

    const mode = stripeIdMode();
    return rows.map((row): OpsTenantSummary => {
      const onboardingCompleted = Boolean(row.onboardingCompletedAt);
      const stripeCustomerId = stripeIdForMode(row, mode, "customer");
      const stripeSubscriptionId = stripeIdForMode(row, mode, "subscription");
      const stripePrimary = resolvePrimaryStripeDashboardUrl({
        stripeCustomerId,
        stripeSubscriptionId,
        testMode: stripeTestMode(),
      });
      const invoiceId = row.btcpayInvoiceId;
      return {
        householdId: row.householdId,
        householdName: row.householdName,
        ownerUserId: row.ownerUserId,
        ownerEmail: row.ownerEmail,
        planId: row.planId ?? "saas_free",
        billingMode: row.billingMode ?? "none",
        subscriptionStatus: row.subscriptionStatus,
        paymentMethod: row.paymentMethod ?? null,
        currentPeriodEnd: row.currentPeriodEnd?.toISOString() ?? null,
        btcpayInvoiceId: invoiceId ?? null,
        btcpayInvoiceUrl: buildBtcpayInvoiceUrl(btcpayBase, invoiceId),
        stripeCustomerId,
        stripeCustomerUrl: stripeUrlForCustomer(stripeCustomerId),
        stripeSubscriptionId,
        stripeSubscriptionUrl: stripeUrlForSubscription(stripeSubscriptionId),
        stripePrimaryUrl: stripePrimary?.href ?? null,
        stripePrimaryLabel: stripePrimary?.label ?? null,
        onboardingCompleted,
        onboardingCompletedAt: row.onboardingCompletedAt?.toISOString() ?? null,
        memberCount: membersByHousehold.get(row.householdId) ?? 0,
        pendingInviteCount: invitesByHousehold.get(row.householdId) ?? 0,
        lastActivityAt: activityByHousehold.get(row.householdId) ?? null,
        householdCreatedAt: row.householdCreatedAt.toISOString(),
        ownerNotesOptIn: notesByOwner.get(row.ownerUserId) ?? "neverAsked",
      };
    });
  });
}

export async function getOpsTenantById(
  householdId: string,
): Promise<OpsTenantSummary | null> {
  const rows = await searchOpsTenants(householdId);
  return rows.find((row) => row.householdId === householdId) ?? null;
}

export async function getOpsTenantDetail(
  householdId: string,
): Promise<OpsTenantDetail | null> {
  const [summary, supportContext, aiAuto] = await Promise.all([
    getOpsTenantById(householdId),
    getOpsTenantSupportContext(householdId),
    readHouseholdAiAuto(householdId),
  ]);

  if (!summary || !supportContext) return null;

  return { ...summary, supportContext, aiAuto };
}
