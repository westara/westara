import "server-only";

import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { STRIPE_SUBSCRIPTION_TAX_OFF } from "@/lib/billing/checkout-tax-shared";
import { getAppBaseUrl, isStripeConfigured } from "@/lib/billing/config";
import {
  countRecentCancellations,
  findCancellationOwners,
  insertCancellationConfirmToken,
  insertContractCancellation,
  loadUserEmail,
  markCancellationEmailed,
} from "@/lib/billing/contract-cancellation-db";
import {
  cancellationAccountLinkNotice,
  cancellationAccountRecordedNotice,
  cancellationCallerReceipt,
} from "@/lib/billing/contract-cancellation-notice-shared";
import {
  buildCancellationMessage,
  type CancellationHouseholdMatch,
  type CancellationPrefill,
  cancellationStatusFor,
  cancellationTrialEndsOn,
  invoiceCoversSubscriptionPeriod,
  normalizeCancellationEmail,
  type PreparedCancellation,
  planStripeCancel,
  proRataRefundCents,
  recordedCancellationSubscriptionId,
  type StripeCancelPlan,
  stripeCancelTargets,
} from "@/lib/billing/contract-cancellation-shared";
import {
  buildCancellationConfirmUrl,
  cancellationConfirmSecret,
  issueCancellationConfirmToken,
} from "@/lib/billing/contract-cancellation-token";
import {
  getStripeClient,
  runWithStripeAccountMode,
} from "@/lib/billing/stripe-client";
import { isStripeResourceMissingError } from "@/lib/billing/stripe-error-shared";
import { recordStripeRefundCreditNoteSafe } from "@/lib/billing/tax-documents";
import { givenDisplayName } from "@/lib/captain/profile/placeholder-name-shared";
import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { households } from "@/lib/db/domain-schema";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { logger } from "@/lib/logger";

export { markCancellationEmailed };

const EMAIL_LIMIT = 8;
const IP_LIMIT = 30;

export class CancellationRateError extends Error {
  constructor() {
    super("RATE_LIMITED");
    this.name = "CancellationRateError";
  }
}

export function cancellationIpHash(ip: string | null): string | null {
  const value = ip?.trim();
  if (!value) return null;
  return createHash("sha256").update(`cancel:ip:${value}`).digest("hex");
}

export async function loadCancellationPrefill(
  userId: string,
): Promise<CancellationPrefill | null> {
  const [row] = await withServiceDb(async (db) =>
    db
      .select({
        name: users.name,
        email: users.email,
        planId: householdBilling.planId,
        billingMode: householdBilling.billingMode,
        subscriptionStatus: householdBilling.subscriptionStatus,
        currentPeriodEnd: householdBilling.currentPeriodEnd,
        compedUntil: householdBilling.compedUntil,
      })
      .from(users)
      .leftJoin(households, eq(households.ownerId, users.id))
      .leftJoin(
        householdBilling,
        eq(householdBilling.householdId, households.id),
      )
      .where(eq(users.id, userId))
      .limit(1),
  );
  const email = row?.email?.trim().toLowerCase();
  if (!email) return null;
  const plan =
    row?.planId === "saas_pro"
      ? "solo"
      : row?.planId === "saas_family"
        ? "family"
        : null;
  return {
    name: givenDisplayName(row?.name),
    accountEmail: email,
    confirmationEmail: email,
    plan,
    trialEndsOn: cancellationTrialEndsOn({
      billingMode: row?.billingMode ?? null,
      subscriptionStatus: row?.subscriptionStatus ?? null,
      periodEnd: row?.currentPeriodEnd ?? null,
      compedUntil: row?.compedUntil ?? null,
      now: new Date(),
    }),
  };
}

export type CancellationNotice = {
  to: string;
  subject: string;
  text: string;
};

export type RecordedCancellation = {
  id: string;
  /** Shown to the caller. Detailed only when the session owns the account. */
  confirmationText: string;
  callerNotice: CancellationNotice;
  /** Stored account email only. Null when no single account matched. */
  accountNotice: CancellationNotice | null;
};

function sessionOwnsAccount(input: {
  sessionUserId: string | null;
  sessionEmail: string | null;
  accountEmail: string;
  matches: CancellationHouseholdMatch[];
}): boolean {
  if (!input.sessionUserId || !input.sessionEmail) return false;
  if (input.sessionEmail !== input.accountEmail) return false;
  return input.matches.some((match) => match.userId === input.sessionUserId);
}

function needsStripeConfirm(
  prepared: PreparedCancellation,
  match: CancellationHouseholdMatch,
): boolean {
  return (
    prepared.kind === "ordinary" &&
    match.paymentMethod === "stripe" &&
    stripeCancelTargets(match).length > 0
  );
}

export async function recordContractCancellation(input: {
  prepared: PreparedCancellation;
  ipHash: string | null;
  now?: Date;
  /** Signed-in user, when the public form was posted with a session. */
  sessionUserId?: string | null;
}): Promise<RecordedCancellation> {
  const now = input.now ?? new Date();
  const recent = await countRecentCancellations(
    input.prepared.accountEmail,
    input.ipHash,
    now,
  );
  if (recent.email >= EMAIL_LIMIT || recent.ip >= IP_LIMIT) {
    throw new CancellationRateError();
  }

  const matches = await findCancellationOwners(input.prepared.accountEmail);
  const sessionUserId = input.sessionUserId ?? null;
  const sessionEmail = sessionUserId
    ? await loadUserEmail(sessionUserId)
    : null;
  const authorized = sessionOwnsAccount({
    sessionUserId,
    sessionEmail,
    accountEmail: input.prepared.accountEmail,
    matches,
  });
  // Stripe reads and writes wait for the account owner.
  const scheduled = authorized
    ? await settleStripeCancellation({ prepared: input.prepared, matches, now })
    : { applied: false, endAt: null, refund: null };
  const status = cancellationStatusFor({
    kind: input.prepared.kind,
    stripePlanned: scheduled.applied,
  });
  const match = matches.length === 1 ? matches[0] : null;
  const sendingConfirmLink =
    !authorized && match != null && needsStripeConfirm(input.prepared, match);
  const detailed = buildCancellationMessage({
    locale: input.prepared.locale,
    receivedAt: now,
    plan: input.prepared.plan,
    kind: input.prepared.kind,
    endAt: scheduled.endAt,
    refund: scheduled.refund,
  });
  const receipt = cancellationCallerReceipt(input.prepared.locale);

  const row = await insertContractCancellation({
    locale: input.prepared.locale,
    kind: input.prepared.kind,
    reason: input.prepared.reason,
    accountName: input.prepared.name,
    accountEmail: input.prepared.accountEmail,
    confirmationEmail: input.prepared.confirmationEmail,
    planChoice: input.prepared.plan,
    timing: input.prepared.timing,
    requestedEndOn: input.prepared.requestedEndOn,
    householdId: match?.householdId ?? null,
    userId: match?.userId ?? null,
    stripeSubscriptionId: (() => {
      const storedId = recordedCancellationSubscriptionId(match);
      return storedId && (scheduled.applied || sendingConfirmLink)
        ? storedId
        : null;
    })(),
    contractEndAt: scheduled.endAt,
    endDateKnown: scheduled.endAt != null,
    status,
    ipHash: input.ipHash,
    createdAt: now,
  });

  let confirmUrl: string | null = null;
  if (!authorized && match && needsStripeConfirm(input.prepared, match)) {
    const secret = cancellationConfirmSecret();
    const issued = secret
      ? issueCancellationConfirmToken({
          cancellationId: row.id,
          now,
          secret,
        })
      : null;
    if (issued) {
      await insertCancellationConfirmToken({
        cancellationId: row.id,
        tokenHash: issued.tokenHash,
        expiresAt: issued.expiresAt,
        createdAt: now,
      });
      confirmUrl = buildCancellationConfirmUrl(getAppBaseUrl(), issued.token);
    } else {
      logger.warn("billing.cancellation.confirm_unconfigured", { id: row.id });
    }
  }

  const accountTo = match?.accountEmail
    ? normalizeCancellationEmail(match.accountEmail)
    : "";
  const accountNotice: CancellationNotice | null = accountTo
    ? authorized
      ? { to: accountTo, subject: detailed.subject, text: detailed.text }
      : confirmUrl
        ? {
            to: accountTo,
            ...cancellationAccountLinkNotice(input.prepared.locale, confirmUrl),
          }
        : {
            to: accountTo,
            ...cancellationAccountRecordedNotice(input.prepared.locale),
          }
    : null;

  logger.info("billing.cancellation.recorded", {
    id: row.id,
    status,
    matched: match != null,
    authorized,
  });

  return {
    id: row.id,
    confirmationText: authorized ? detailed.text : receipt.text,
    callerNotice: {
      to: input.prepared.confirmationEmail,
      subject: receipt.subject,
      text: receipt.text,
    },
    accountNotice,
  };
}

export async function settleStripeCancellation(input: {
  prepared: PreparedCancellation;
  matches: CancellationHouseholdMatch[];
  now: Date;
}): Promise<{
  applied: boolean;
  endAt: Date | null;
  refund: { cents: number; currency: string } | null;
}> {
  const match = input.matches.length === 1 ? input.matches[0] : null;
  const targets = match ? stripeCancelTargets(match) : [];
  if (!match || targets.length === 0) {
    const plan = planStripeCancel({
      prepared: input.prepared,
      matches: input.matches,
      now: input.now,
    });
    return applyStripePlan(plan);
  }

  let appliedAll = true;
  let endAt: Date | null = null;
  let refund: { cents: number; currency: string } | null = null;
  for (const target of targets) {
    const result = await runWithStripeAccountMode(target.mode, async () => {
      const enriched = await enrichStripeTerms([
        { ...match, stripeSubscriptionId: target.subscriptionId },
      ]);
      return applyStripePlan(
        planStripeCancel({
          prepared: input.prepared,
          matches: enriched,
          now: input.now,
        }),
      );
    });
    if (!result.applied) appliedAll = false;
    if (result.endAt && (!endAt || result.endAt.getTime() > endAt.getTime())) {
      endAt = result.endAt;
    }
    if (target.mode === "live" && result.refund) refund = result.refund;
    else if (!refund && result.refund) refund = result.refund;
  }
  if (!appliedAll) return { applied: false, endAt: null, refund: null };
  return { applied: true, endAt, refund };
}

async function enrichStripeTerms(
  matches: CancellationHouseholdMatch[],
): Promise<CancellationHouseholdMatch[]> {
  if (matches.length !== 1) return matches;
  const match = matches[0];
  if (
    match?.paymentMethod !== "stripe" ||
    !match?.stripeSubscriptionId ||
    !isStripeConfigured()
  ) {
    return matches;
  }
  try {
    const stripe = getStripeClient();
    const subscription = await stripe.subscriptions.retrieve(
      match.stripeSubscriptionId,
    );
    const item = subscription.items.data[0];
    const interval = item?.price?.recurring?.interval;
    const billingInterval: "month" | "year" | null =
      interval === "year" ? "year" : interval === "month" ? "month" : null;
    return [
      {
        ...match,
        billingInterval,
        startedAt:
          typeof subscription.start_date === "number"
            ? new Date(subscription.start_date * 1000)
            : null,
        periodStart:
          typeof item?.current_period_start === "number"
            ? new Date(item.current_period_start * 1000)
            : null,
        periodEnd:
          typeof item?.current_period_end === "number"
            ? new Date(item.current_period_end * 1000)
            : match.periodEnd,
        cancelAtPeriodEnd: subscription.cancel_at_period_end === true,
        cancelAt:
          typeof subscription.cancel_at === "number"
            ? new Date(subscription.cancel_at * 1000)
            : null,
      },
    ];
  } catch (error) {
    if (!isStripeResourceMissingError(error)) {
      logger.warn("billing.cancellation.term_unread", {
        message: error instanceof Error ? error.message : String(error),
      });
    }
    return matches;
  }
}

async function applyStripePlan(plan: StripeCancelPlan): Promise<{
  applied: boolean;
  endAt: Date | null;
  refund: { cents: number; currency: string } | null;
}> {
  if (plan.action === "none")
    return { applied: false, endAt: null, refund: null };
  if (plan.action === "report") {
    return { applied: true, endAt: plan.endAt, refund: null };
  }
  if (!isStripeConfigured())
    return { applied: false, endAt: null, refund: null };

  try {
    const stripe = getStripeClient();
    const updated =
      plan.action === "period_end"
        ? await stripe.subscriptions.update(plan.subscriptionId, {
            cancel_at_period_end: true,
            ...STRIPE_SUBSCRIPTION_TAX_OFF,
          })
        : await stripe.subscriptions.update(plan.subscriptionId, {
            cancel_at: plan.cancelAtUnix,
            ...STRIPE_SUBSCRIPTION_TAX_OFF,
          });
    const item = updated.items.data[0];
    const unix =
      plan.action === "at"
        ? (updated.cancel_at ?? plan.cancelAtUnix)
        : (item?.current_period_end ?? null);
    const endAt = typeof unix === "number" ? new Date(unix * 1000) : null;
    let refund: { cents: number; currency: string } | null = null;
    if (plan.action === "at" && plan.refundPrepaid === true) {
      try {
        refund = await refundYearlyPrepaid({
          subscriptionId: plan.subscriptionId,
          cancelAtUnix: plan.cancelAtUnix,
          periodStartUnix: item?.current_period_start ?? null,
          periodEndUnix: item?.current_period_end ?? null,
        });
      } catch (error) {
        if (!isStripeResourceMissingError(error)) {
          logger.warn("billing.cancellation.refund_failed", {
            message: error instanceof Error ? error.message : String(error),
          });
        }
      }
    }
    return { applied: true, endAt, refund };
  } catch (error) {
    if (isStripeResourceMissingError(error)) {
      return { applied: true, endAt: null, refund: null };
    }
    logger.warn("billing.cancellation.stripe_failed", {
      message: error instanceof Error ? error.message : String(error),
    });
    return { applied: false, endAt: null, refund: null };
  }
}

async function refundYearlyPrepaid(input: {
  subscriptionId: string;
  cancelAtUnix: number;
  periodStartUnix: number | null;
  periodEndUnix: number | null;
}): Promise<{ cents: number; currency: string } | null> {
  const periodStartUnix = input.periodStartUnix;
  const periodEndUnix = input.periodEndUnix;
  if (periodStartUnix == null || periodEndUnix == null) return null;
  const stripe = getStripeClient();
  const listed = await stripe.invoices.list({
    subscription: input.subscriptionId,
    status: "paid",
    limit: 24,
    expand: ["data.payments"],
  });
  const invoice = listed.data.find(
    (row) =>
      row.amount_paid > 0 &&
      invoiceCoversSubscriptionPeriod({
        periodStart: row.period_start,
        periodEnd: row.period_end,
        subscriptionPeriodStart: periodStartUnix,
        subscriptionPeriodEnd: periodEndUnix,
      }),
  );
  if (!invoice) return null;
  const payment =
    invoice.payments?.data.find((row) => row.status === "paid") ??
    invoice.payments?.data[0];
  const paymentIntent = stripeId(payment?.payment.payment_intent);
  const charge = stripeId(payment?.payment.charge);
  const refundTarget = paymentIntent
    ? { payment_intent: paymentIntent }
    : charge
      ? { charge }
      : null;
  if (!refundTarget) return null;
  const prior = await stripe.refunds.list({ ...refundTarget, limit: 100 });
  const alreadyRefunded = prior.data.reduce((sum, row) => {
    if (row.status === "failed" || row.status === "canceled") return sum;
    return sum + row.amount;
  }, 0);
  const remaining = invoice.amount_paid - alreadyRefunded;
  const cents = Math.min(
    remaining,
    proRataRefundCents({
      amountPaidCents: invoice.amount_paid,
      periodStartUnix,
      periodEndUnix,
      cancelAtUnix: input.cancelAtUnix,
    }),
  );
  if (cents <= 0) return null;
  const refund = await stripe.refunds.create(
    {
      amount: cents,
      reason: "requested_by_customer",
      ...refundTarget,
    },
    {
      idempotencyKey: `yearly-cancel:${input.subscriptionId}:${input.cancelAtUnix}`,
    },
  );
  if (refund.status === "failed" || refund.status === "canceled") return null;
  logger.info("billing.cancellation.refunded", {
    cents: refund.amount,
    currency: refund.currency,
  });
  await recordStripeRefundCreditNoteSafe({
    invoice,
    subscriptionId: input.subscriptionId,
    refundId: refund.id,
    refundCents: refund.amount,
    currency: refund.currency,
  });
  return { cents: refund.amount, currency: refund.currency };
}

function stripeId(
  value: string | { id: string } | null | undefined,
): string | null {
  if (!value) return null;
  return typeof value === "string" ? value : value.id;
}
