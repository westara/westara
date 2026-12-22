import "server-only";

import { count, eq, ilike, inArray, or, sql } from "drizzle-orm";

import { getBtcpayBaseUrl, getStripeSecretKey } from "@/lib/billing/config";
import { resolveStripeAccountMode } from "@/lib/billing/stripe-mode";
import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import {
  billingDonationEventsArchive,
  householdBillingArchive,
} from "@/lib/db/billing-archive-schema";
import { buildBtcpayInvoiceUrl } from "@/lib/ops/billing-integration-shared";
import {
  buildStripeCustomerDashboardUrl,
  buildStripePaymentDashboardUrl,
  buildStripeSubscriptionDashboardUrl,
  isStripeTestModeFromSecretKey,
  resolvePrimaryStripeDashboardUrl,
} from "@/lib/ops/stripe-links-shared";
import type {
  OpsArchivedDonationEvent,
  OpsArchivedTenantDetail,
  OpsArchivedTenantSummary,
} from "@/lib/ops/tenant-billing-archive-shared";

const SEARCH_LIMIT = 50;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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

function stripeUrlsForBilling(input: {
  stripeCustomerId: string | null;
  stripeSubscriptionId?: string | null;
}) {
  const stripePrimary = resolvePrimaryStripeDashboardUrl({
    stripeCustomerId: input.stripeCustomerId,
    stripeSubscriptionId: input.stripeSubscriptionId,
    testMode: stripeTestMode(),
  });
  return {
    stripeCustomerUrl: stripeUrlForCustomer(input.stripeCustomerId),
    stripeSubscriptionUrl: stripeUrlForSubscription(
      input.stripeSubscriptionId ?? null,
    ),
    stripePrimaryUrl: stripePrimary?.href ?? null,
    stripePrimaryLabel: stripePrimary?.label ?? null,
  };
}

function archiveSearchClause(q: string) {
  const pattern = escapeIlikePattern(q);
  const clauses = [
    ilike(householdBillingArchive.householdName, pattern),
    ilike(householdBillingArchive.ownerEmail, pattern),
    ilike(users.email, pattern),
  ];

  if (UUID_RE.test(q)) {
    clauses.push(eq(householdBillingArchive.householdId, q));
    clauses.push(eq(householdBillingArchive.ownerId, q));
  }
  if (q.startsWith("cus_")) {
    clauses.push(eq(householdBillingArchive.stripeCustomerId, q));
  }
  if (q.startsWith("sub_")) {
    clauses.push(eq(householdBillingArchive.stripeSubscriptionId, q));
  }
  if (
    q.length >= 8 &&
    !q.includes("@") &&
    !q.startsWith("cus_") &&
    !q.startsWith("sub_")
  ) {
    clauses.push(eq(householdBillingArchive.btcpayInvoiceId, q));
  }

  return or(...clauses);
}

function mapSummaryRow(row: {
  archiveId: string;
  householdId: string;
  householdName: string;
  ownerUserId: string;
  ownerEmail: string | null;
  liveOwnerEmail?: string | null;
  planId: string;
  billingMode: string;
  subscriptionStatus: string | null;
  paymentMethod?: string | null;
  btcpayInvoiceId?: string | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId?: string | null;
  archivedAt: Date;
  archiveReason: string;
  householdCreatedAt: Date | null;
  donationEventCount: number;
}): OpsArchivedTenantSummary {
  const btcpayInvoiceId = row.btcpayInvoiceId ?? null;
  return {
    archiveId: row.archiveId,
    householdId: row.householdId,
    householdName: row.householdName,
    ownerUserId: row.ownerUserId,
    ownerEmail: row.ownerEmail ?? row.liveOwnerEmail ?? "—",
    planId: row.planId,
    billingMode: row.billingMode,
    subscriptionStatus: row.subscriptionStatus,
    paymentMethod: row.paymentMethod ?? null,
    btcpayInvoiceId,
    btcpayInvoiceUrl: buildBtcpayInvoiceUrl(
      getBtcpayBaseUrl(),
      btcpayInvoiceId,
    ),
    stripeCustomerId: row.stripeCustomerId,
    stripeSubscriptionId: row.stripeSubscriptionId ?? null,
    ...stripeUrlsForBilling({
      stripeCustomerId: row.stripeCustomerId,
      stripeSubscriptionId: row.stripeSubscriptionId,
    }),
    archivedAt: row.archivedAt.toISOString(),
    archiveReason: row.archiveReason,
    householdCreatedAt: row.householdCreatedAt?.toISOString() ?? null,
    donationEventCount: row.donationEventCount,
  };
}

/** Search immutable billing archives for deleted households. */
export async function searchOpsArchivedTenants(
  query: string,
): Promise<OpsArchivedTenantSummary[]> {
  await resolveStripeAccountMode();
  const q = query.trim();
  if (!q) return [];

  return withServiceDb(async (db) => {
    const rows = await db
      .select({
        archiveId: householdBillingArchive.id,
        householdId: householdBillingArchive.householdId,
        householdName: householdBillingArchive.householdName,
        ownerUserId: householdBillingArchive.ownerId,
        ownerEmail: householdBillingArchive.ownerEmail,
        liveOwnerEmail: users.email,
        planId: householdBillingArchive.planId,
        billingMode: householdBillingArchive.billingMode,
        subscriptionStatus: householdBillingArchive.subscriptionStatus,
        paymentMethod: householdBillingArchive.paymentMethod,
        btcpayInvoiceId: householdBillingArchive.btcpayInvoiceId,
        stripeCustomerId: householdBillingArchive.stripeCustomerId,
        stripeSubscriptionId: householdBillingArchive.stripeSubscriptionId,
        archivedAt: householdBillingArchive.archivedAt,
        archiveReason: householdBillingArchive.archiveReason,
        householdCreatedAt: householdBillingArchive.householdCreatedAt,
      })
      .from(householdBillingArchive)
      .leftJoin(users, eq(householdBillingArchive.ownerId, users.id))
      .where(archiveSearchClause(q))
      .orderBy(sql`${householdBillingArchive.archivedAt} DESC`)
      .limit(SEARCH_LIMIT);

    if (rows.length === 0) return [];

    const householdIds = [...new Set(rows.map((row) => row.householdId))];
    const donationCounts = await db
      .select({
        householdId: billingDonationEventsArchive.householdId,
        total: count(),
      })
      .from(billingDonationEventsArchive)
      .where(inArray(billingDonationEventsArchive.householdId, householdIds))
      .groupBy(billingDonationEventsArchive.householdId);

    const countsByHousehold = new Map(
      donationCounts.map((row) => [row.householdId, Number(row.total)]),
    );

    return rows.map((row) =>
      mapSummaryRow({
        ...row,
        donationEventCount: countsByHousehold.get(row.householdId) ?? 0,
      }),
    );
  });
}

export async function getOpsArchivedTenantDetail(
  archiveId: string,
): Promise<OpsArchivedTenantDetail | null> {
  await resolveStripeAccountMode();
  return withServiceDb(async (db) => {
    const [billingRow] = await db
      .select({
        archiveId: householdBillingArchive.id,
        householdId: householdBillingArchive.householdId,
        householdName: householdBillingArchive.householdName,
        ownerUserId: householdBillingArchive.ownerId,
        ownerEmail: householdBillingArchive.ownerEmail,
        liveOwnerEmail: users.email,
        planId: householdBillingArchive.planId,
        billingMode: householdBillingArchive.billingMode,
        subscriptionStatus: householdBillingArchive.subscriptionStatus,
        paymentMethod: householdBillingArchive.paymentMethod,
        btcpayInvoiceId: householdBillingArchive.btcpayInvoiceId,
        stripeCustomerId: householdBillingArchive.stripeCustomerId,
        stripeSubscriptionId: householdBillingArchive.stripeSubscriptionId,
        currentPeriodEnd: householdBillingArchive.currentPeriodEnd,
        supporterTier: householdBillingArchive.supporterTier,
        supporterSince: householdBillingArchive.supporterSince,
        compedUntil: householdBillingArchive.compedUntil,
        compedNote: householdBillingArchive.compedNote,
        archivedAt: householdBillingArchive.archivedAt,
        archiveReason: householdBillingArchive.archiveReason,
        householdCreatedAt: householdBillingArchive.householdCreatedAt,
      })
      .from(householdBillingArchive)
      .leftJoin(users, eq(householdBillingArchive.ownerId, users.id))
      .where(eq(householdBillingArchive.id, archiveId))
      .limit(1);

    if (!billingRow) return null;

    const [donationCountRow] = await db
      .select({ total: count() })
      .from(billingDonationEventsArchive)
      .where(
        eq(billingDonationEventsArchive.householdId, billingRow.householdId),
      );

    const donationEvents = await db
      .select({
        id: billingDonationEventsArchive.id,
        kind: billingDonationEventsArchive.kind,
        status: billingDonationEventsArchive.status,
        amountCents: billingDonationEventsArchive.amountCents,
        currency: billingDonationEventsArchive.currency,
        eventCreatedAt: billingDonationEventsArchive.eventCreatedAt,
        completedAt: billingDonationEventsArchive.completedAt,
        stripeCheckoutSessionId:
          billingDonationEventsArchive.stripeCheckoutSessionId,
        stripePaymentIntentId:
          billingDonationEventsArchive.stripePaymentIntentId,
      })
      .from(billingDonationEventsArchive)
      .where(
        eq(billingDonationEventsArchive.householdId, billingRow.householdId),
      )
      .orderBy(sql`${billingDonationEventsArchive.eventCreatedAt} DESC`)
      .limit(100);

    const summary = mapSummaryRow({
      archiveId: billingRow.archiveId,
      householdId: billingRow.householdId,
      householdName: billingRow.householdName,
      ownerUserId: billingRow.ownerUserId,
      ownerEmail: billingRow.ownerEmail ?? billingRow.liveOwnerEmail,
      planId: billingRow.planId,
      billingMode: billingRow.billingMode,
      subscriptionStatus: billingRow.subscriptionStatus,
      paymentMethod: billingRow.paymentMethod,
      btcpayInvoiceId: billingRow.btcpayInvoiceId,
      stripeCustomerId: billingRow.stripeCustomerId,
      stripeSubscriptionId: billingRow.stripeSubscriptionId,
      archivedAt: billingRow.archivedAt,
      archiveReason: billingRow.archiveReason,
      householdCreatedAt: billingRow.householdCreatedAt,
      donationEventCount: Number(donationCountRow?.total ?? 0),
    });

    return {
      ...summary,
      stripeSubscriptionId: billingRow.stripeSubscriptionId,
      currentPeriodEnd: billingRow.currentPeriodEnd?.toISOString() ?? null,
      supporterTier: billingRow.supporterTier,
      supporterSince: billingRow.supporterSince?.toISOString() ?? null,
      compedUntil: billingRow.compedUntil?.toISOString() ?? null,
      compedNote: billingRow.compedNote,
      donationEvents: donationEvents.map(
        (event): OpsArchivedDonationEvent => ({
          id: event.id,
          kind: event.kind,
          status: event.status,
          amountCents: event.amountCents,
          currency: event.currency,
          eventCreatedAt: event.eventCreatedAt.toISOString(),
          completedAt: event.completedAt?.toISOString() ?? null,
          stripeCheckoutSessionId: event.stripeCheckoutSessionId,
          stripePaymentIntentId: event.stripePaymentIntentId,
          stripePaymentIntentUrl: event.stripePaymentIntentId
            ? buildStripePaymentDashboardUrl(
                event.stripePaymentIntentId,
                stripeTestMode(),
              )
            : null,
        }),
      ),
    };
  });
}

/** Resolve archive row by former household UUID (latest snapshot). */
export async function getOpsArchivedTenantByHouseholdId(
  householdId: string,
): Promise<OpsArchivedTenantDetail | null> {
  await resolveStripeAccountMode();
  return withServiceDb(async (db) => {
    const [latest] = await db
      .select({ archiveId: householdBillingArchive.id })
      .from(householdBillingArchive)
      .where(eq(householdBillingArchive.householdId, householdId))
      .orderBy(sql`${householdBillingArchive.archivedAt} DESC`)
      .limit(1);

    if (!latest) return null;
    return getOpsArchivedTenantDetail(latest.archiveId);
  });
}
