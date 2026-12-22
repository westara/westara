import "server-only";

import {
  hasValidWithdrawalEarlyPerformanceConsent,
  type WithdrawalEarlyPerformanceConsent,
} from "@captain/billing-shared";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import {
  type BillingCheckoutSource,
  logBillingAnalytics,
} from "@/lib/billing/billing-analytics";
import { abandonOtherOpenBtcpayInvoices } from "@/lib/billing/btcpay-activate";
import {
  BtcpayClientError,
  createBtcpayInvoice,
  markBtcpayInvoiceInvalid,
} from "@/lib/billing/btcpay-client";
import { btcpayRenewalAmountCentsForHousehold } from "@/lib/billing/btcpay-founder-price";
import {
  type BtcpayInvoiceKind,
  eurosToCents,
  formatBtcpayAmountEur,
  mapBtcpayRemoteStatus,
} from "@/lib/billing/btcpay-shared";
import {
  getAppBaseUrl,
  getBtcpayPeriodDays,
  getBtcpayPlanAmountEuros,
} from "@/lib/billing/config";
import {
  hasStripeActiveSubscription,
  householdHasActivePaidSubscription,
  loadSaasBillingRow,
} from "@/lib/billing/load-saas-billing-row";
import {
  assertBtcpayConfiguredForCheckout,
  assertSaaSSubscriptionsEnabled,
} from "@/lib/billing/mode";
import { refuseDemoSubscription } from "@/lib/billing/refuse-demo-billing";
import { expireSignupTrialIfNeeded } from "@/lib/billing/signup-trial";
import { SubscriptionError } from "@/lib/billing/subscription-errors";
import {
  buildCompedBillingFlags,
  buildSignupTrialBillingFlags,
  canSelectPaidPlan,
  isPlanDowngrade,
  type SaasSubscriptionPlan,
} from "@/lib/billing/subscriptions-shared";
import {
  normalizeTaxCountry,
  OSS_IP_COUNTRY_METADATA_KEY,
} from "@/lib/billing/tax-document-shared";
import { recordWithdrawalConsentAudit } from "@/lib/billing/withdrawal-consent-audit";
import { withServiceDb } from "@/lib/db";
import { billingBtcpayInvoices } from "@/lib/db/billing-schema";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { users } from "@/lib/db/schema";
import { getPrimaryHouseholdForUser } from "@/lib/entitlements/household";
import { getPlanDefinition } from "@/lib/entitlements/plans-shared";
import { householdMembersFitLimit } from "@/lib/household/household-seats-shared";
import { countHouseholdMembers } from "@/lib/household/members";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";
import { resolveRequestLocale } from "@/lib/i18n/resolve-locale";
import { logger } from "@/lib/logger";
import { ensurePlatformRuntimeSettingsLoaded } from "@/lib/ops/platform-runtime-settings";

/** Postgres unique_violation — used when open-invoice unique index conflicts. */
export function isPostgresUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  if ("code" in error && (error as { code?: string }).code === "23505") {
    return true;
  }
  // Drizzle / drivers often nest DatabaseError on `cause`.
  const cause =
    "cause" in error ? (error as { cause?: unknown }).cause : undefined;
  // `typeof null === "object"` — guard null before `in`.
  if (cause == null || typeof cause !== "object") return false;
  return "code" in cause && (cause as { code?: string }).code === "23505";
}

export type BtcpayCheckoutResult = {
  mode: "checkout";
  url: string;
  invoiceId: string;
  paymentMethod: "btcpay";
  reused: boolean;
};

async function loadUserEmail(userId: string): Promise<string | null> {
  const [row] = await withServiceDb(async (db) =>
    db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1),
  );
  return row?.email?.trim().toLowerCase() ?? null;
}

async function findOpenInvoice(input: {
  householdId: string;
  planId: string;
  kind: BtcpayInvoiceKind;
}): Promise<{
  btcpayInvoiceId: string;
  checkoutUrl: string;
  metadata: unknown;
} | null> {
  return withServiceDb(async (db) => {
    const filters = [
      eq(billingBtcpayInvoices.householdId, input.householdId),
      eq(billingBtcpayInvoices.planId, input.planId),
      eq(billingBtcpayInvoices.kind, input.kind),
      inArray(billingBtcpayInvoices.status, ["pending", "processing"]),
    ];
    const [row] = await db
      .select({
        btcpayInvoiceId: billingBtcpayInvoices.btcpayInvoiceId,
        checkoutUrl: billingBtcpayInvoices.checkoutUrl,
        metadata: billingBtcpayInvoices.metadata,
      })
      .from(billingBtcpayInvoices)
      .where(and(...filters))
      .orderBy(desc(billingBtcpayInvoices.createdAt))
      .limit(1);
    if (!row?.checkoutUrl || !row.btcpayInvoiceId) return null;
    return {
      btcpayInvoiceId: row.btcpayInvoiceId,
      checkoutUrl: row.checkoutUrl,
      metadata: row.metadata,
    };
  });
}

function openInvoiceToResult(
  open: {
    btcpayInvoiceId: string;
    checkoutUrl: string;
  },
  reused: boolean,
): BtcpayCheckoutResult {
  return {
    mode: "checkout",
    url: open.checkoutUrl,
    invoiceId: open.btcpayInvoiceId,
    paymentMethod: "btcpay",
    reused,
  };
}

/** Best-effort invalidate a remote invoice that lost the open-invoice race. */
async function abandonOrphanRemoteInvoice(
  invoiceId: string,
  reason: string,
): Promise<void> {
  const ok = await markBtcpayInvoiceInvalid(invoiceId);
  logger.warn("btcpay.invoice.orphan_abandoned", {
    invoiceId,
    reason,
    invalidated: ok,
  });
}

type CreateInvoiceCoreInput = {
  householdId: string;
  userId: string;
  targetPlan: SaasSubscriptionPlan;
  kind: BtcpayInvoiceKind;
  source: BillingCheckoutSource;
  email?: string | null;
  ossIpCountry?: string | null;
};

/**
 * Create or reuse a Greenfield invoice for a plan attempt.
 *
 * Concurrency:
 * 1. Fast path: reuse open invoice of same kind
 * 2. Create remote invoice (HTTP outside DB lock)
 * 3. Persist under advisory xact lock + partial unique index; if another
 *    worker won, invalidate this remote and return the winner
 */
async function createInvoiceCore(
  input: CreateInvoiceCoreInput,
): Promise<BtcpayCheckoutResult> {
  await ensurePlatformRuntimeSettingsLoaded();
  const euros = getBtcpayPlanAmountEuros(input.targetPlan);
  if (euros == null) {
    throw new SubscriptionError("BTCPAY_AMOUNT_NOT_CONFIGURED");
  }

  // Always scope reuse by kind so checkout never reuses a renewal invoice
  // (and vice versa). Kind is required for open-invoice lookup.
  const existingOpen = await findOpenInvoice({
    householdId: input.householdId,
    planId: input.targetPlan,
    kind: input.kind,
  });
  if (existingOpen) {
    return openInvoiceToResult(existingOpen, true);
  }

  const periodDays = getBtcpayPeriodDays();
  const ossIpCountry = normalizeTaxCountry(input.ossIpCountry);
  const listAmountCents = eurosToCents(euros);
  // Founder price (AGB Ziffer 6 Abs. 3): a renewal of an unbroken founder run
  // charges the booked amount. Checkout and plan change charge the list.
  const amountCents =
    input.kind === "renewal"
      ? await btcpayRenewalAmountCentsForHousehold({
          householdId: input.householdId,
          planId: input.targetPlan,
          listAmountCents,
        })
      : listAmountCents;
  const amount = formatBtcpayAmountEur(amountCents / 100);
  const baseUrl = getAppBaseUrl();
  const orderId = `captain-${input.householdId.slice(0, 8)}-${input.targetPlan}-${Date.now()}`;
  // invoice id is not known yet — client uses household denorm + optional ?invoice= from sessionStorage.
  const successUrl = `${baseUrl}/settings/billing?subscription=success&btcpay=waiting`;
  const notificationUrl = `${baseUrl}/api/billing/webhooks/btcpay`;

  let invoice: Awaited<ReturnType<typeof createBtcpayInvoice>>;
  try {
    invoice = await createBtcpayInvoice({
      amount,
      currency: "EUR",
      orderId,
      redirectUrl: successUrl,
      notificationUrl,
      metadata: {
        deployment: "saas",
        household_id: input.householdId,
        user_id: input.userId,
        target_plan_id: input.targetPlan,
        upgrade_source: input.source,
        kind: input.kind,
        period_days: periodDays,
        ...(input.email ? { buyer_email: input.email } : {}),
        ...(ossIpCountry
          ? { [OSS_IP_COUNTRY_METADATA_KEY]: ossIpCountry }
          : {}),
      },
    });
  } catch (error) {
    if (error instanceof BtcpayClientError) {
      throw new SubscriptionError(error.message);
    }
    throw error;
  }

  if (!invoice.checkoutLink) {
    throw new SubscriptionError("BTCPAY_CHECKOUT_LINK_MISSING");
  }

  const now = new Date();
  const lockKey = `btcpay-create:${input.householdId}:${input.targetPlan}:${input.kind}`;

  try {
    const persisted = await withServiceDb(async (db) =>
      db.transaction(async (tx) => {
        // Serialize concurrent inserts for this household/plan/kind.
        await tx.execute(
          sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`,
        );

        // Another worker may have inserted while we were on Greenfield HTTP.
        const [openUnderLock] = await tx
          .select({
            btcpayInvoiceId: billingBtcpayInvoices.btcpayInvoiceId,
            checkoutUrl: billingBtcpayInvoices.checkoutUrl,
          })
          .from(billingBtcpayInvoices)
          .where(
            and(
              eq(billingBtcpayInvoices.householdId, input.householdId),
              eq(billingBtcpayInvoices.planId, input.targetPlan),
              eq(billingBtcpayInvoices.kind, input.kind),
              inArray(billingBtcpayInvoices.status, ["pending", "processing"]),
            ),
          )
          .orderBy(desc(billingBtcpayInvoices.createdAt))
          .limit(1);

        if (openUnderLock?.checkoutUrl && openUnderLock.btcpayInvoiceId) {
          return {
            mode: "reused" as const,
            open: {
              btcpayInvoiceId: openUnderLock.btcpayInvoiceId,
              checkoutUrl: openUnderLock.checkoutUrl,
            },
          };
        }

        await tx.insert(billingBtcpayInvoices).values({
          householdId: input.householdId,
          userId: input.userId,
          planId: input.targetPlan,
          kind: input.kind,
          btcpayInvoiceId: invoice.id,
          amountCents,
          currency: "EUR",
          status: mapBtcpayRemoteStatus(invoice.status),
          checkoutUrl: invoice.checkoutLink,
          periodDays,
          metadata: {
            orderId,
            upgrade_source: input.source,
            ...(ossIpCountry
              ? { [OSS_IP_COUNTRY_METADATA_KEY]: ossIpCountry }
              : {}),
          },
          createdAt: now,
          updatedAt: now,
        });

        await tx
          .update(householdBilling)
          .set({
            btcpayInvoiceId: invoice.id,
            updatedAt: now,
          })
          .where(eq(householdBilling.householdId, input.householdId));

        return { mode: "created" as const };
      }),
    );

    if (persisted.mode === "reused") {
      await abandonOrphanRemoteInvoice(
        invoice.id,
        "lost_open_invoice_race_under_lock",
      );
      return openInvoiceToResult(persisted.open, true);
    }
  } catch (error) {
    if (isPostgresUniqueViolation(error)) {
      // Partial unique index race — another open row for this key.
      const winner = await findOpenInvoice({
        householdId: input.householdId,
        planId: input.targetPlan,
        kind: input.kind,
      });
      await abandonOrphanRemoteInvoice(
        invoice.id,
        "unique_open_invoice_conflict",
      );
      if (winner) {
        return openInvoiceToResult(winner, true);
      }
      // No winner found — already invalidated orphan; surface the DB error.
      throw error;
    }
    // Local insert failed after remote create — invalidate so the customer
    // cannot pay an invoice we will never activate.
    await abandonOrphanRemoteInvoice(invoice.id, "local_persist_failed");
    throw error;
  }

  logBillingAnalytics("billing.checkout_started", {
    userId: input.userId,
    householdId: input.householdId,
    planId: input.targetPlan,
    source: input.source,
  });

  logger.info("btcpay.invoice.created", {
    householdId: input.householdId,
    planId: input.targetPlan,
    invoiceId: invoice.id,
    kind: input.kind,
  });

  return {
    mode: "checkout",
    url: invoice.checkoutLink,
    invoiceId: invoice.id,
    paymentMethod: "btcpay",
    reused: false,
  };
}

/**
 * Owner-session checkout / plan change via BTCPay.
 */
export async function createBtcpaySubscriptionCheckout(
  userId: string,
  targetPlan: SaasSubscriptionPlan,
  options?: {
    source?: BillingCheckoutSource;
    kind?: BtcpayInvoiceKind;
    /** § 356 Abs. 5 BGB dual consent (required for user-initiated paid checkout). */
    withdrawalConsent?: WithdrawalEarlyPerformanceConsent | null;
    /** ISO country from the Vercel header. OSS evidence stored on the invoice. */
    ossIpCountry?: string | null;
  },
): Promise<BtcpayCheckoutResult> {
  await refuseDemoSubscription(userId);
  assertSaaSSubscriptionsEnabled();
  assertBtcpayConfiguredForCheckout();

  // Renewal invoices are not a new distance-sale consent step.
  if (
    options?.kind !== "renewal" &&
    !hasValidWithdrawalEarlyPerformanceConsent(options?.withdrawalConsent)
  ) {
    throw new SubscriptionError("WITHDRAWAL_CONSENT_REQUIRED");
  }

  const household = await getPrimaryHouseholdForUser(userId);
  if (household?.role !== "owner") {
    throw new SubscriptionError("OWNER_REQUIRED");
  }

  await expireSignupTrialIfNeeded(household.id);
  const billing = await loadSaasBillingRow(household.id);
  if (!billing) {
    throw new SubscriptionError("SAAS_HOUSEHOLD_REQUIRED");
  }

  if (hasStripeActiveSubscription(billing)) {
    throw new SubscriptionError("BTCPAY_STRIPE_SUBSCRIPTION_ACTIVE");
  }

  const kind: BtcpayInvoiceKind = options?.kind ?? "checkout";
  const compedFlags = buildCompedBillingFlags({
    billingMode: billing.billingMode,
    compedUntil: billing.compedUntil,
    compedNote: billing.compedNote,
    formatLocale: formatLocaleForUiLocale(await resolveRequestLocale()),
  });
  const hasActiveSubscription = householdHasActivePaidSubscription(billing);

  if (
    hasActiveSubscription &&
    billing.subscriptionStatus !== "active" &&
    kind !== "renewal"
  ) {
    throw new SubscriptionError("INVALID_PLAN_CHANGE");
  }

  if (kind === "checkout" || kind === "plan_change") {
    const signupTrialFlags = buildSignupTrialBillingFlags({
      billingMode: billing.billingMode,
      trialEndsAt: billing.compedUntil,
    });
    if (
      !canSelectPaidPlan(billing.planId, targetPlan, {
        isComped: compedFlags.isComped,
        isSignupTrial: signupTrialFlags.isSignupTrial,
        hasActiveSubscription,
      })
    ) {
      throw new SubscriptionError("INVALID_PLAN_CHANGE");
    }

    if (isPlanDowngrade(billing.planId, targetPlan)) {
      const memberCount = await countHouseholdMembers(household.id);
      const memberLimit =
        getPlanDefinition(targetPlan).quotas.max_household_members;
      if (!householdMembersFitLimit(memberCount, memberLimit)) {
        throw new SubscriptionError("PLAN_DOWNGRADE_MEMBERS_EXCEED");
      }
    }
  }

  const email = await loadUserEmail(userId);
  if (
    hasActiveSubscription &&
    billing.planId !== targetPlan &&
    kind !== "renewal"
  ) {
    await abandonOtherOpenBtcpayInvoices({ householdId: household.id });
  }
  const result = await createInvoiceCore({
    householdId: household.id,
    userId,
    targetPlan,
    kind,
    source: options?.source ?? "usage_tab",
    email,
    ossIpCountry: options?.ossIpCountry,
  });

  if (
    kind !== "renewal" &&
    hasValidWithdrawalEarlyPerformanceConsent(options?.withdrawalConsent)
  ) {
    await recordWithdrawalConsentAudit({
      userId,
      householdId: household.id,
      planId: targetPlan,
      paymentMethod: "btcpay",
      source: options?.source,
      consent: options?.withdrawalConsent as WithdrawalEarlyPerformanceConsent,
      mode: "checkout",
    });
  }

  return result;
}

/**
 * Service/cron path — no session; household must already be BTCPay-billed.
 */
export async function createBtcpayRenewalInvoiceForHousehold(input: {
  householdId: string;
  ownerUserId: string;
  planId: SaasSubscriptionPlan;
}): Promise<BtcpayCheckoutResult> {
  await refuseDemoSubscription(input.ownerUserId);
  assertSaaSSubscriptionsEnabled();
  assertBtcpayConfiguredForCheckout();

  const billing = await loadSaasBillingRow(input.householdId);
  if (!billing) {
    throw new SubscriptionError("SAAS_HOUSEHOLD_REQUIRED");
  }
  if (billing.paymentMethod !== "btcpay") {
    throw new SubscriptionError("BTCPAY_PAYMENT_METHOD_REQUIRED");
  }
  if (billing.planId !== input.planId) {
    throw new SubscriptionError("INVALID_PLAN_CHANGE");
  }

  const email = await loadUserEmail(input.ownerUserId);
  return createInvoiceCore({
    householdId: input.householdId,
    userId: input.ownerUserId,
    targetPlan: input.planId,
    kind: "renewal",
    source: "usage_tab",
    email,
  });
}

/** Mark renewal invoice as emailed (dedupe). */
export async function markBtcpayRenewalEmailSent(
  btcpayInvoiceId: string,
): Promise<void> {
  const invoiceId = btcpayInvoiceId.trim();
  if (!invoiceId) return;
  const now = new Date();
  await withServiceDb(async (db) => {
    const [row] = await db
      .select({ metadata: billingBtcpayInvoices.metadata })
      .from(billingBtcpayInvoices)
      .where(eq(billingBtcpayInvoices.btcpayInvoiceId, invoiceId))
      .limit(1);
    if (!row) return;
    const meta =
      row.metadata && typeof row.metadata === "object"
        ? { ...(row.metadata as Record<string, unknown>) }
        : {};
    if (meta.renewal_email_sent_at) return;
    meta.renewal_email_sent_at = now.toISOString();
    await db
      .update(billingBtcpayInvoices)
      .set({ metadata: meta, updatedAt: now })
      .where(eq(billingBtcpayInvoices.btcpayInvoiceId, invoiceId));
  });
}

export function btcpayInvoiceRenewalEmailSent(metadata: unknown): boolean {
  if (!metadata || typeof metadata !== "object") return false;
  return Boolean(
    (metadata as { renewal_email_sent_at?: string }).renewal_email_sent_at,
  );
}
