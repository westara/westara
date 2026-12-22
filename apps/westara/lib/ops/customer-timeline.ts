import "server-only";

import { and, asc, desc, eq, or } from "drizzle-orm";

import { type CaptainDb, withServiceDb } from "@/lib/db";
import {
  billingBtcpayInvoices,
  billingStripeEvents,
  contractRequests,
  householdBilling,
  householdMembers,
  households,
  profiles,
  users,
} from "@/lib/db/schema";
import {
  type CustomerTimelineFacts,
  type CustomerTimelineSnapshot,
  type CustomerTimelineStamp,
  customerTimelineFromFacts,
} from "@/lib/ops/customer-timeline-shared";

function iso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

function stamp(
  id: string,
  at: Date | string | null | undefined,
): CustomerTimelineStamp | null {
  const when = iso(at);
  if (!when) return null;
  return { id, at: when };
}

/**
 * Read-only billing story for one captain.
 * Life events come from the account. Billing steps come from the household
 * row, cancellation requests, settled Bitcoin plan changes, and Stripe
 * webhook rows that carry this household id.
 */
export async function loadCustomerTimeline(
  userId: string,
  now: Date = new Date(),
  householdHint?: string | null,
): Promise<CustomerTimelineSnapshot | null> {
  const loaded = await withServiceDb(async (db) => {
    const [user] = await db
      .select({
        id: users.id,
        lastSeenAt: users.lastSeenAt,
        signedUpAt: profiles.createdAt,
      })
      .from(users)
      .leftJoin(profiles, eq(profiles.id, users.id))
      .where(eq(users.id, userId))
      .limit(1);
    if (!user) return null;

    const householdId = await resolveTimelineHousehold(
      db,
      userId,
      householdHint ?? null,
    );

    const [billing] = householdId
      ? await db
          .select({
            signupTrialUsedAt: householdBilling.signupTrialUsedAt,
            firstPaidAt: householdBilling.firstPaidAt,
            subscriptionStatus: householdBilling.subscriptionStatus,
            currentPeriodEnd: householdBilling.currentPeriodEnd,
          })
          .from(householdBilling)
          .where(eq(householdBilling.householdId, householdId))
          .limit(1)
      : [];

    const cancelRows = await db
      .select({
        id: contractRequests.id,
        type: contractRequests.type,
        status: contractRequests.status,
        submittedAt: contractRequests.submittedAt,
        executedAt: contractRequests.executedAt,
        objectedAt: contractRequests.objectedAt,
        contractEndAt: contractRequests.contractEndAt,
      })
      .from(contractRequests)
      .where(
        householdId
          ? or(
              eq(contractRequests.matchedUserId, userId),
              eq(contractRequests.matchedHouseholdId, householdId),
            )
          : eq(contractRequests.matchedUserId, userId),
      );

    const planRows = householdId
      ? await db
          .select({
            id: billingBtcpayInvoices.id,
            settledAt: billingBtcpayInvoices.settledAt,
            createdAt: billingBtcpayInvoices.createdAt,
          })
          .from(billingBtcpayInvoices)
          .where(
            and(
              eq(billingBtcpayInvoices.householdId, householdId),
              eq(billingBtcpayInvoices.kind, "plan_change"),
              eq(billingBtcpayInvoices.status, "settled"),
            ),
          )
      : [];

    const stripeRows = householdId
      ? await loadStripeTimelineRows(db, householdId)
      : [];

    return { user, householdId, billing, cancelRows, planRows, stripeRows };
  });

  if (!loaded) return null;

  const cancels: CustomerTimelineStamp[] = [];
  const expiries: CustomerTimelineStamp[] = [];
  const comebacks: CustomerTimelineStamp[] = [];
  const seenCancel = new Set<string>();
  for (const row of loaded.cancelRows) {
    if (row.type !== "cancel" || row.status === "rejected") continue;
    if (seenCancel.has(row.id)) continue;
    seenCancel.add(row.id);
    const cancel = stamp(row.id, row.executedAt ?? row.submittedAt);
    if (cancel) cancels.push(cancel);
    if (row.objectedAt) {
      const comeback = stamp(row.id, row.objectedAt);
      if (comeback) comebacks.push(comeback);
    } else if (row.executedAt && row.contractEndAt) {
      const expiry = stamp(row.id, row.contractEndAt);
      if (expiry) expiries.push(expiry);
    }
  }

  const ended =
    loaded.billing?.subscriptionStatus === "canceled" ||
    loaded.billing?.subscriptionStatus === "unpaid" ||
    loaded.billing?.subscriptionStatus === "incomplete_expired";
  if (ended && loaded.billing?.currentPeriodEnd) {
    const expiry = stamp("period-end", loaded.billing.currentPeriodEnd);
    if (expiry) expiries.push(expiry);
  }

  const facts: CustomerTimelineFacts = {
    signedUpAt: iso(loaded.user.signedUpAt),
    firstSeenAt: null,
    lastSeenAt: iso(loaded.user.lastSeenAt),
    trialStartedAt: iso(loaded.billing?.signupTrialUsedAt),
    paidAt: iso(loaded.billing?.firstPaidAt),
    planChanges: planRowsToStamps(loaded.planRows),
    cancels,
    expiries,
    comebacks,
    stripeEvents: loaded.stripeRows.flatMap((row) => {
      const at = iso(row.processedAt);
      return at ? [{ id: row.id, type: row.type, at }] : [];
    }),
  };

  return {
    userId,
    householdId: loaded.householdId,
    events: customerTimelineFromFacts(facts, now),
  };
}

async function resolveTimelineHousehold(
  db: CaptainDb,
  userId: string,
  hint: string | null,
): Promise<string | null> {
  if (hint) {
    const [ownedHint] = await db
      .select({ id: households.id })
      .from(households)
      .where(and(eq(households.id, hint), eq(households.ownerId, userId)))
      .limit(1);
    if (ownedHint) return ownedHint.id;

    const [memberHint] = await db
      .select({ householdId: householdMembers.householdId })
      .from(householdMembers)
      .where(
        and(
          eq(householdMembers.householdId, hint),
          eq(householdMembers.userId, userId),
        ),
      )
      .limit(1);
    if (memberHint) return memberHint.householdId;
  }

  const [owned] = await db
    .select({ id: households.id })
    .from(households)
    .where(eq(households.ownerId, userId))
    .orderBy(asc(households.createdAt))
    .limit(1);
  if (owned) return owned.id;

  const [member] = await db
    .select({ householdId: householdMembers.householdId })
    .from(householdMembers)
    .where(eq(householdMembers.userId, userId))
    .orderBy(asc(householdMembers.joinedAt))
    .limit(1);
  return member?.householdId ?? null;
}

const stripeEventColumns = {
  id: billingStripeEvents.id,
  type: billingStripeEvents.type,
  processedAt: billingStripeEvents.processedAt,
};

/** First paid invoice and the latest subscription deletion. Renewals stay out. */
async function loadStripeTimelineRows(db: CaptainDb, householdId: string) {
  const paid = await db
    .select(stripeEventColumns)
    .from(billingStripeEvents)
    .where(
      and(
        eq(billingStripeEvents.householdId, householdId),
        eq(billingStripeEvents.type, "invoice.paid"),
      ),
    )
    .orderBy(asc(billingStripeEvents.processedAt))
    .limit(1);
  const deleted = await db
    .select(stripeEventColumns)
    .from(billingStripeEvents)
    .where(
      and(
        eq(billingStripeEvents.householdId, householdId),
        eq(billingStripeEvents.type, "customer.subscription.deleted"),
      ),
    )
    .orderBy(desc(billingStripeEvents.processedAt))
    .limit(1);
  return [...paid, ...deleted];
}

function planRowsToStamps(
  rows: readonly { id: string; settledAt: Date | null; createdAt: Date }[],
): CustomerTimelineStamp[] {
  const stamps: CustomerTimelineStamp[] = [];
  for (const row of rows) {
    const next = stamp(row.id, row.settledAt ?? row.createdAt);
    if (next) stamps.push(next);
  }
  return stamps;
}
