import "server-only";

import { and, eq } from "drizzle-orm";

import { HOUSEHOLD_BILLING_ARCHIVE_REASON } from "@/lib/billing/household-billing-archive-shared";
import type { CaptainDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import {
  billingDonationEventsArchive,
  householdBillingArchive,
} from "@/lib/db/billing-archive-schema";
import {
  billingBtcpayInvoices,
  billingDonationEvents,
} from "@/lib/db/billing-schema";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { households } from "@/lib/db/schema";
import { getDeploymentMode } from "@/lib/deployment/mode";
import { defaultPlanForDeploymentMode } from "@/lib/entitlements/plans-shared";

export type ArchiveHouseholdBillingResult = {
  archivedBilling: boolean;
  archivedDonationEvents: number;
  skippedDuplicate: boolean;
};

type HouseholdArchiveContext = {
  id: string;
  name: string;
  ownerId: string;
  ownerEmail: string | null;
  createdAt: Date;
};

async function loadHouseholdArchiveContext(
  db: CaptainDb,
  householdId: string,
): Promise<HouseholdArchiveContext | null> {
  const [row] = await db
    .select({
      id: households.id,
      name: households.name,
      ownerId: households.ownerId,
      ownerEmail: users.email,
      createdAt: households.createdAt,
    })
    .from(households)
    .leftJoin(users, eq(households.ownerId, users.id))
    .where(eq(households.id, householdId))
    .limit(1);

  if (!row) return null;
  return row;
}

async function billingArchiveExists(
  db: CaptainDb,
  householdId: string,
  archiveReason: string,
): Promise<boolean> {
  const [existing] = await db
    .select({ id: householdBillingArchive.id })
    .from(householdBillingArchive)
    .where(
      and(
        eq(householdBillingArchive.householdId, householdId),
        eq(householdBillingArchive.archiveReason, archiveReason),
      ),
    )
    .limit(1);
  return Boolean(existing);
}

async function insertBillingArchiveSnapshot(
  db: CaptainDb,
  household: HouseholdArchiveContext,
  archiveReason: string,
  billing: typeof householdBilling.$inferSelect | null,
): Promise<boolean> {
  const defaultPlan = defaultPlanForDeploymentMode(getDeploymentMode());
  const snapshot = billing ?? {
    planId: defaultPlan,
    billingMode: "none",
    stripeCustomerId: null,
    stripeSubscriptionId: null,
    stripeCustomerIdSandbox: null,
    stripeSubscriptionIdSandbox: null,
    subscriptionStatus: null,
    currentPeriodEnd: null,
    paymentMethod: null,
    btcpayInvoiceId: null,
    supporterTier: "none",
    supporterSince: null,
    compedUntil: null,
    compedNote: null,
    signupTrialUsedAt: null,
    firstPaidAt: null,
    updatedAt: new Date(),
  };

  await db.insert(householdBillingArchive).values({
    householdId: household.id,
    ownerId: household.ownerId,
    ownerEmail: household.ownerEmail,
    householdName: household.name,
    householdCreatedAt: household.createdAt,
    archiveReason,
    planId: snapshot.planId,
    billingMode: snapshot.billingMode,
    stripeCustomerId: snapshot.stripeCustomerId,
    stripeSubscriptionId: snapshot.stripeSubscriptionId,
    stripeCustomerIdSandbox: snapshot.stripeCustomerIdSandbox,
    stripeSubscriptionIdSandbox: snapshot.stripeSubscriptionIdSandbox,
    subscriptionStatus: snapshot.subscriptionStatus,
    currentPeriodEnd: snapshot.currentPeriodEnd,
    paymentMethod: snapshot.paymentMethod,
    btcpayInvoiceId: snapshot.btcpayInvoiceId,
    supporterTier: snapshot.supporterTier,
    supporterSince: snapshot.supporterSince,
    compedUntil: snapshot.compedUntil,
    compedNote: snapshot.compedNote,
    signupTrialUsedAt: snapshot.signupTrialUsedAt,
    firstPaidAt: snapshot.firstPaidAt,
    billingUpdatedAt: billing?.updatedAt ?? null,
  });
  return true;
}

/**
 * Copy live billing rows into immutable archive tables before household teardown.
 * Idempotent per (household_id, archive_reason). Operational rows are purged later.
 */
export async function archiveHouseholdBillingBeforeDelete(
  db: CaptainDb,
  householdId: string,
  archiveReason: string = HOUSEHOLD_BILLING_ARCHIVE_REASON.householdDeleted,
): Promise<ArchiveHouseholdBillingResult> {
  const household = await loadHouseholdArchiveContext(db, householdId);
  if (!household) {
    throw new Error("HOUSEHOLD_NOT_FOUND");
  }

  const alreadyArchived = await billingArchiveExists(
    db,
    householdId,
    archiveReason,
  );

  const [billing] = await db
    .select()
    .from(householdBilling)
    .where(eq(householdBilling.householdId, householdId))
    .limit(1);

  const donationEvents = await db
    .select()
    .from(billingDonationEvents)
    .where(eq(billingDonationEvents.householdId, householdId));

  let archivedBilling = false;
  if (!alreadyArchived && (billing || donationEvents.length > 0)) {
    await insertBillingArchiveSnapshot(
      db,
      household,
      archiveReason,
      billing ?? null,
    );
    archivedBilling = true;
  }

  let archivedDonationEvents = 0;
  if (donationEvents.length > 0) {
    const inserted = await db
      .insert(billingDonationEventsArchive)
      .values(
        donationEvents.map((event) => ({
          sourceEventId: event.id,
          householdId: household.id,
          ownerId: household.ownerId,
          householdName: household.name,
          userId: event.userId,
          kind: event.kind,
          stripeCheckoutSessionId: event.stripeCheckoutSessionId,
          stripePaymentIntentId: event.stripePaymentIntentId,
          stripeSubscriptionId: event.stripeSubscriptionId,
          amountCents: event.amountCents,
          currency: event.currency,
          status: event.status,
          eventCreatedAt: event.createdAt,
          completedAt: event.completedAt,
          archiveReason,
        })),
      )
      .onConflictDoNothing({
        target: billingDonationEventsArchive.sourceEventId,
      })
      .returning({ id: billingDonationEventsArchive.id });
    archivedDonationEvents = inserted.length;
  }

  return {
    archivedBilling: archivedBilling || alreadyArchived,
    archivedDonationEvents,
    skippedDuplicate: alreadyArchived,
  };
}

/**
 * Remove operational billing rows after archive (required before household delete).
 * Covers all household_id RESTRICT FKs: donation events, BTCPay invoices, billing row.
 */
export async function purgeOperationalHouseholdBilling(
  db: CaptainDb,
  householdId: string,
): Promise<void> {
  await db
    .delete(billingDonationEvents)
    .where(eq(billingDonationEvents.householdId, householdId));
  // billing_btcpay_invoices.household_id is ON DELETE RESTRICT — must purge first.
  await db
    .delete(billingBtcpayInvoices)
    .where(eq(billingBtcpayInvoices.householdId, householdId));
  await db
    .delete(householdBilling)
    .where(eq(householdBilling.householdId, householdId));
}

type TeardownHouseholdBillingOptions = {
  /** When false, skip archive (ephemeral test users only). */
  archive?: boolean;
};

/**
 * Archive (optional) + purge billing so a household row can be deleted.
 * Used by household delete and test user teardown.
 */
export async function teardownHouseholdBillingForDelete(
  db: CaptainDb,
  householdId: string,
  options: TeardownHouseholdBillingOptions = {},
): Promise<ArchiveHouseholdBillingResult | null> {
  const shouldArchive = options.archive !== false;
  const archived = shouldArchive
    ? await archiveHouseholdBillingBeforeDelete(db, householdId)
    : null;
  await purgeOperationalHouseholdBilling(db, householdId);
  return archived;
}

/** Archive only — keeps operational billing for Stripe cancellation. */
export async function archiveHouseholdBillingSnapshot(
  db: CaptainDb,
  householdId: string,
): Promise<ArchiveHouseholdBillingResult> {
  return archiveHouseholdBillingBeforeDelete(db, householdId);
}

/** Tear down owned households before profile/user delete (billing FK is restrict). */
export async function teardownOwnedHouseholdsForUserDelete(
  db: CaptainDb,
  ownerId: string,
  options: TeardownHouseholdBillingOptions = {},
): Promise<void> {
  const ownedHouseholds = await db
    .select({ id: households.id })
    .from(households)
    .where(eq(households.ownerId, ownerId));

  for (const household of ownedHouseholds) {
    await teardownHouseholdBillingForDelete(db, household.id, options);
    await db.delete(households).where(eq(households.id, household.id));
  }
}
