/**
 * § 312k BGB cancellation button + § 356a BGB withdrawal function.
 * Client-safe contract: input schema, receipt shape, withdrawal window, and the
 * pure decision of what the server does with a declaration.
 */

import { z } from "zod";

import { isActiveSubscriptionStatus } from "@/lib/billing/subscription-sync-shared";

export const CONTRACT_REQUEST_TYPES = ["cancel", "withdraw"] as const;
export type ContractRequestType = (typeof CONTRACT_REQUEST_TYPES)[number];

export const CONTRACT_REQUEST_KINDS = ["ordinary", "extraordinary"] as const;
export type ContractRequestKind = (typeof CONTRACT_REQUEST_KINDS)[number];

/**
 * `received` → just stored (after() not yet run).
 * `pending_review` → recorded, irreversible step waits for the ops check +
 *   super_admin Execute (§9 Legal NOTES; SLA 1 working day).
 * `objected` → "Das war ich nicht" used; Execute is blocked.
 * A future confirmation-link trigger can add e.g. `confirmed` here; the only
 * gate is {@link canExecuteContractRequest}.
 */
export const CONTRACT_REQUEST_STATUSES = [
  "received",
  "pending_review",
  "processed",
  "needs_review",
  "objected",
  "rejected",
] as const;
export type ContractRequestStatus = (typeof CONTRACT_REQUEST_STATUSES)[number];

/**
 * How a declaration is carried out (Legal NOTES §9). The declaration itself
 * always takes effect at submit; only the execution differs:
 * - ordinary cancellation → reversible Stripe schedule right away
 *   (cancel_at_period_end / cancel_at, undone by the objection link);
 * - extraordinary cancellation + withdrawal → irreversible (access ends,
 *   refund), so nothing touches Stripe until ops Execute.
 */
export type ContractExecutionMode = "immediate_reversible" | "ops_execute";

export function contractExecutionMode(
  type: ContractRequestType,
  kind: ContractRequestKind,
): ContractExecutionMode {
  return type === "cancel" && kind === "ordinary"
    ? "immediate_reversible"
    : "ops_execute";
}

/** Single gate for the irreversible step (ops Execute today). */
export function canExecuteContractRequest(row: {
  status: ContractRequestStatus;
  objectedAt: Date | null;
  executedAt: Date | null;
}): boolean {
  return row.status === "pending_review" && !row.objectedAt && !row.executedAt;
}

/**
 * S1 (Quality HOLD cc2c029): an anonymous ordinary cancellation must not be
 * able to end paid access before the account owner can undo it. When the
 * contract end falls inside this window after the declaration, the Stripe
 * schedule is NOT set at submit. The declaration is recorded as effective
 * (receipt + end date go out immediately, § 312k Abs. 4) and the schedule is
 * applied by the deferred-apply cron {@link CONTRACT_DEFERRED_APPLY_LEAD_HOURS}
 * before the end, so the customer is never billed for a new period.
 */
export const CONTRACT_REVERT_WINDOW_DAYS = 7;

/**
 * How long before the contract end the deferred Stripe schedule is applied.
 * The cron runs hourly, so this leaves several retries before the renewal.
 */
export const CONTRACT_DEFERRED_APPLY_LEAD_HOURS = 6;

export const DEFERRED_STRIPE_ACTION_PREFIX = "deferred_";

export type DeferrableStripeAction =
  | "set_cancel_at_period_end"
  | "set_cancel_at_date";

export function deferredStripeAction(action: DeferrableStripeAction): string {
  return `${DEFERRED_STRIPE_ACTION_PREFIX}${action}`;
}

/** The underlying schedule of a deferred row (null = not deferred). */
export function parseDeferredStripeAction(
  value: string | null | undefined,
): DeferrableStripeAction | null {
  if (!value?.startsWith(DEFERRED_STRIPE_ACTION_PREFIX)) return null;
  const inner = value.slice(DEFERRED_STRIPE_ACTION_PREFIX.length);
  return inner === "set_cancel_at_period_end" || inner === "set_cancel_at_date"
    ? inner
    : null;
}

/**
 * When to apply a reversible schedule later instead of now, or null to apply
 * it right away (end outside the window, or too close to defer safely).
 *
 * Date-source rule (Legal NOTES §9.1a no. 2): only `set_cancel_at_period_end`
 * is ever deferred, and its contract end is the subscription's Stripe
 * `current_period_end` (UTC seconds, `ContractSubscriptionFacts.periodEnd`).
 * `stripe_apply_at` is exactly that minus
 * {@link CONTRACT_DEFERRED_APPLY_LEAD_HOURS}. `set_cancel_at_date` carries a
 * locally computed date (requested day / yearly anniversary) and is always
 * applied at once, so no second, drifting date source can reach the job.
 */
export function deferredStripeApplyAt(input: {
  stripeAction: string;
  /** Must be Stripe's current_period_end of the matched subscription. */
  stripePeriodEnd: Date | null;
  submittedAt: Date;
  now: Date;
}): Date | null {
  if (input.stripeAction !== "set_cancel_at_period_end") return null;
  if (!input.stripePeriodEnd) return null;
  const end = input.stripePeriodEnd.getTime();
  const windowMs = CONTRACT_REVERT_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  if (end - input.submittedAt.getTime() >= windowMs) return null;
  const applyAt = end - CONTRACT_DEFERRED_APPLY_LEAD_HOURS * 60 * 60 * 1000;
  // Less than the lead left: set it now, never risk a renewal charge.
  if (applyAt <= input.now.getTime()) return null;
  return new Date(applyAt);
}

/** What the "Das war ich nicht" link did. */
export const CONTRACT_OBJECTION_OUTCOMES = [
  /** Ordinary cancel: Stripe schedule reverted, subscription continues. */
  "reverted",
  /** Pending (not executed): execution blocked. */
  "blocked",
  /** Already executed / revert failed: recorded, ops must follow up. */
  "needs_ops",
] as const;
export type ContractObjectionOutcome =
  (typeof CONTRACT_OBJECTION_OUTCOMES)[number];

export const CONTRACT_WINDOW_STATUSES = [
  "within",
  "outside_window",
  "unknown",
] as const;
export type ContractWindowStatus = (typeof CONTRACT_WINDOW_STATUSES)[number];

export type ContractMatchRole = "owner" | "member" | "none";

/**
 * Default withdrawal period (§ 355 Abs. 2 BGB). It can run longer (§ 356
 * Abs. 3/4 BGB), so this only classifies — it never blocks a declaration.
 */
export const WITHDRAWAL_WINDOW_DAYS = 14;

export const CONTRACT_PLAN_HINTS = ["solo", "family", "unknown"] as const;
export type ContractPlanHint = (typeof CONTRACT_PLAN_HINTS)[number];

export const CONTRACT_REQUEST_LIMITS = {
  name: 120,
  email: 254,
  contractRef: 120,
  reason: 2000,
} as const;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isRealIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

const trimmed = (max: number) => z.string().trim().max(max);

const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .max(CONTRACT_REQUEST_LIMITS.email)
  .pipe(z.email());

const optionalText = (max: number) =>
  trimmed(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

const optionalDate = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || isRealIsoDate(v), { message: "INVALID_DATE" });

/**
 * Wire body for POST /api/legal/contract-requests.
 * Legal NOTES: only name + account e-mail are required; no reason for a
 * withdrawal; an extraordinary cancellation without a reason is accepted
 * and treated as ordinary (the visitor is told so).
 */
export const contractRequestInputSchema = z
  .object({
    type: z.enum(CONTRACT_REQUEST_TYPES),
    kind: z.enum(CONTRACT_REQUEST_KINDS).default("ordinary"),
    name: trimmed(CONTRACT_REQUEST_LIMITS.name).min(1),
    /** Account e-mail (identification). */
    email: emailField,
    /** Receipt address — defaults to the account e-mail. */
    confirmationEmail: z
      .string()
      .trim()
      .optional()
      .nullable()
      .transform((v) => (v ? v : null))
      .pipe(emailField.nullable()),
    plan: z.enum(CONTRACT_PLAN_HINTS).default("unknown"),
    contractRef: optionalText(CONTRACT_REQUEST_LIMITS.contractRef),
    /** Cancel: desired end date. Null = next possible date. */
    requestedDate: optionalDate,
    /** Withdraw: optional order date. */
    orderDate: optionalDate,
    reason: optionalText(CONTRACT_REQUEST_LIMITS.reason),
    /** Honeypot — real browsers leave it empty. */
    website: z.string().max(500).optional().nullable(),
    turnstileToken: z.string().max(4096).optional().nullable(),
    locale: z.string().max(16).optional().nullable(),
  })
  .transform((value) => {
    const isCancel = value.type === "cancel";
    const extraordinaryWithoutReason =
      isCancel && value.kind === "extraordinary" && !value.reason;
    return {
      type: value.type,
      kind:
        isCancel && value.kind === "extraordinary" && value.reason
          ? ("extraordinary" as const)
          : ("ordinary" as const),
      extraordinaryWithoutReason,
      name: value.name,
      email: value.email,
      confirmationEmail: value.confirmationEmail ?? value.email,
      plan: value.plan,
      contractRef: value.contractRef,
      requestedDate: isCancel ? value.requestedDate : null,
      orderDate: isCancel ? null : value.orderDate,
      // Withdrawal never carries a reason (§ 356a: none may be asked).
      reason: isCancel && value.kind === "extraordinary" ? value.reason : null,
      website: value.website ?? "",
      turnstileToken: value.turnstileToken ?? null,
      locale: value.locale ?? null,
    };
  });

export type ContractRequestInput = z.output<typeof contractRequestInputSchema>;

/**
 * What the visitor sees on screen after submitting. Deliberately identical
 * whether or not the e-mail belongs to an account (anti-enumeration): the
 * concrete end date / refund amount only goes to the account inbox.
 */
export type ContractRequestReceipt = {
  /**
   * Repeat submit (same Berlin day/type/kind/email): the server returns no
   * stored data at all; the client shows what it entered itself.
   */
  generic?: boolean;
  reference: string;
  type: ContractRequestType;
  kind: ContractRequestKind;
  /** Extraordinary was selected without a reason → treated as ordinary. */
  extraordinaryWithoutReason: boolean;
  submittedAt: string;
  name: string;
  email: string;
  confirmationEmail: string;
  plan: ContractPlanHint;
  contractRef: string | null;
  requestedDate: string | null;
  orderDate: string | null;
  reason: string | null;
};

/** Short, human-quotable reference from the row id. */
export function contractRequestReference(id: string): string {
  return id.replace(/-/g, "").slice(0, 10).toUpperCase();
}

// ── Europe/Berlin calendar helpers (no tz library) ──

const BERLIN_TZ = "Europe/Berlin";

function berlinParts(at: Date): {
  y: number;
  m: number;
  d: number;
  hh: number;
  mm: number;
  ss: number;
} {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: BERLIN_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(
    fmt.formatToParts(at).map((p) => [p.type, p.value]),
  );
  return {
    y: Number(parts.year),
    m: Number(parts.month),
    d: Number(parts.day),
    hh: Number(parts.hour),
    mm: Number(parts.minute),
    ss: Number(parts.second),
  };
}

/** Calendar day in Berlin, `YYYY-MM-DD`. */
export function berlinDayKey(at: Date): string {
  const { y, m, d } = berlinParts(at);
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Instant of 23:59:59.999 Berlin time on the given calendar day. */
export function berlinEndOfDay(y: number, m: number, d: number): Date {
  const guess = Date.UTC(y, m - 1, d, 23, 59, 59, 999);
  const p = berlinParts(new Date(guess));
  const localAsUtc = Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm, p.ss, 999);
  const offset = localAsUtc - guess;
  return new Date(guess - offset);
}

/**
 * Last instant of the withdrawal period. § 187 Abs. 1 / § 188 Abs. 1 BGB: the
 * conclusion day is not counted; the period ends at the end of day 14 (Berlin).
 */
export function withdrawalWindowEndsAt(concludedAt: Date): Date {
  const { y, m, d } = berlinParts(concludedAt);
  const target = new Date(Date.UTC(y, m - 1, d + WITHDRAWAL_WINDOW_DAYS));
  return berlinEndOfDay(
    target.getUTCFullYear(),
    target.getUTCMonth() + 1,
    target.getUTCDate(),
  );
}

export function resolveWithdrawalWindowStatus(
  concludedAt: Date | null,
  at: Date,
): ContractWindowStatus {
  if (!concludedAt || Number.isNaN(concludedAt.getTime())) return "unknown";
  if (at.getTime() < concludedAt.getTime()) return "within";
  return at.getTime() <= withdrawalWindowEndsAt(concludedAt).getTime()
    ? "within"
    : "outside_window";
}

// ── Decision ──

export type ContractSubscriptionFacts = {
  id: string;
  status: string;
  cancelAtPeriodEnd: boolean;
  /** End of the current billing period (trial end while trialing). */
  periodEnd: Date | null;
  /** Stripe `start_date` = checkout = contract conclusion (trial start). */
  startedAt: Date | null;
  /**
   * First paid billing anchor: `billing_cycle_anchor`, else `trial_end`,
   * else `start_date`. Year one and the monthly anniversaries count from
   * here, not from the trial start.
   */
  billingAnchorAt?: Date | null;
  /** Billing interval of the primary price. */
  interval: "month" | "year" | null;
};

export type ContractMatchFacts = {
  role: ContractMatchRole;
  /** Owner owns several paid households — ops must pick. */
  ambiguous?: boolean;
  paymentMethod: "stripe" | "btcpay" | null;
  /** Live Stripe subscription (null when none / Bitcoin). */
  subscription: ContractSubscriptionFacts | null;
};

export type ContractReviewReason =
  | "extraordinary"
  | "no_match"
  | "non_owner"
  | "ambiguous_household"
  | "bitcoin_plan"
  | "no_active_subscription"
  | "yearly_refund_due"
  | "outside_window"
  | "window_unknown"
  | "refund_due";

export type ContractStripeAction =
  | "set_cancel_at_period_end"
  | "set_cancel_at_date"
  | "cancel_immediately"
  | "already_scheduled"
  | "none";

export type ContractRequestDecision = {
  status: Extract<ContractRequestStatus, "processed" | "needs_review">;
  stripeAction: ContractStripeAction;
  reviewReason: ContractReviewReason | null;
  refundReviewRequired: boolean;
  /** Known contract end when the decision alone fixes it. */
  contractEndAt: Date | null;
  /** `set_cancel_at_date` target. */
  cancelAt: Date | null;
};

function review(
  reason: ContractReviewReason,
  extra?: Partial<ContractRequestDecision>,
): ContractRequestDecision {
  return {
    status: "needs_review",
    stripeAction: "none",
    reviewReason: reason,
    refundReviewRequired: false,
    contractEndAt: null,
    cancelAt: null,
    ...extra,
  };
}

function isLiveStripeSubscription(
  sub: ContractSubscriptionFacts | null,
): sub is ContractSubscriptionFacts {
  return Boolean(sub && isActiveSubscriptionStatus(sub.status));
}

/**
 * Yearly plan past its first year (AGB 8(3)): the contract continues and can be cancelled
 * with one month's notice, landing on a monthly anniversary of the start.
 * Unused full months are refunded at 1/12 of the yearly price (ops queue).
 */
export function contractBillingAnchor(
  sub: Pick<ContractSubscriptionFacts, "startedAt" | "billingAnchorAt">,
): Date | null {
  return sub.billingAnchorAt ?? sub.startedAt ?? null;
}

export function isYearlyAfterFirstTerm(
  sub: Pick<
    ContractSubscriptionFacts,
    "interval" | "startedAt" | "billingAnchorAt" | "status"
  >,
  now: Date,
): boolean {
  const anchor = contractBillingAnchor(sub);
  if (sub.interval !== "year" || !anchor) return false;
  if (sub.status === "trialing") return false;
  const firstTermEnd = addMonthsClamped(anchor, 12);
  return now.getTime() > firstTermEnd.getTime();
}

/**
 * Notice for yearly plans after year one. Change the rule HERE: the end date
 * is the first monthly anniversary of the subscription start that lies at
 * least this many months after the declaration.
 */
export const YEARLY_AFTER_FIRST_TERM_NOTICE_MONTHS = 1;

/** Add calendar months (UTC), clamping the day: 31 Jan + 1 → 28/29 Feb. */
export function addMonthsClamped(at: Date, months: number): Date {
  const y = at.getUTCFullYear();
  const m = at.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(
      y,
      m,
      Math.min(at.getUTCDate(), lastDay),
      at.getUTCHours(),
      at.getUTCMinutes(),
      at.getUTCSeconds(),
      at.getUTCMilliseconds(),
    ),
  );
}

/**
 * Earliest end for a yearly plan after year one: the first monthly
 * anniversary of `startedAt` that is ≥ declaration + notice. Each anniversary
 * is derived from the start (day clamped to the month's last day), so a
 * 31st start gives 30 Apr, 31 May, … and never drifts.
 */
export function yearlyNoticeEndAt(startedAt: Date, now: Date): Date {
  const floor = addMonthsClamped(now, YEARLY_AFTER_FIRST_TERM_NOTICE_MONTHS);
  let k = Math.max(
    0,
    (now.getUTCFullYear() - startedAt.getUTCFullYear()) * 12 +
      (now.getUTCMonth() - startedAt.getUTCMonth()) -
      1,
  );
  let at = addMonthsClamped(startedAt, k);
  while (at.getTime() < floor.getTime()) {
    k += 1;
    at = addMonthsClamped(startedAt, k);
  }
  return at;
}

/**
 * End date for an ordinary cancellation of a yearly plan after year one.
 * A later requested date is honoured, but never past
 * max(notice anniversary, paid period end) — at most the paid period plus
 * one notice step, so no new yearly charge is ever triggered by the request.
 */
export function yearlyAfterFirstTermEndAt(input: {
  startedAt: Date;
  periodEnd: Date | null;
  now: Date;
  requestedDate: string | null;
}): Date {
  const notice = yearlyNoticeEndAt(input.startedAt, input.now);
  const requested = input.requestedDate
    ? requestedDateEndsAt(input.requestedDate)
    : null;
  let at =
    requested && requested.getTime() > notice.getTime() ? requested : notice;
  if (input.periodEnd) {
    const cap = Math.max(notice.getTime(), input.periodEnd.getTime());
    if (at.getTime() > cap) at = new Date(cap);
  }
  return at;
}

/** End of the requested calendar day in Berlin. */
export function requestedDateEndsAt(requestedDate: string): Date {
  const [y, m, d] = requestedDate.split("-").map(Number);
  return berlinEndOfDay(y ?? 1970, m ?? 1, d ?? 1);
}

function scheduleOrdinaryEnd(
  sub: ContractSubscriptionFacts,
  requestedDate: string | null,
): Pick<
  ContractRequestDecision,
  "stripeAction" | "contractEndAt" | "cancelAt"
> {
  if (
    requestedDate &&
    sub.periodEnd &&
    requestedDate > berlinDayKey(sub.periodEnd)
  ) {
    const at = requestedDateEndsAt(requestedDate);
    return {
      stripeAction: "set_cancel_at_date",
      contractEndAt: at,
      cancelAt: at,
    };
  }
  return {
    stripeAction: sub.cancelAtPeriodEnd
      ? "already_scheduled"
      : "set_cancel_at_period_end",
    contractEndAt: sub.periodEnd,
    cancelAt: null,
  };
}

/**
 * Pure decision. Automation is limited to Stripe scheduling / immediate
 * cancel on withdrawal. Refunds are only calculated, never executed here.
 */
export function decideContractRequest(input: {
  type: ContractRequestType;
  kind: ContractRequestKind;
  requestedDate: string | null;
  match: ContractMatchFacts;
  windowStatus: ContractWindowStatus | null;
  now: Date;
}): ContractRequestDecision {
  const { match } = input;

  if (input.type === "cancel") {
    if (match.role === "none") return review("no_match");
    if (match.role === "member") return review("non_owner");
    if (match.ambiguous) return review("ambiguous_household");
    if (match.paymentMethod === "btcpay" && !match.subscription) {
      return review("bitcoin_plan");
    }
    const sub = match.subscription;
    if (!isLiveStripeSubscription(sub)) return review("no_active_subscription");
    const anchor = contractBillingAnchor(sub);
    if (anchor && isYearlyAfterFirstTerm(sub, input.now)) {
      const at = yearlyAfterFirstTermEndAt({
        // Anniversaries count from the billing anchor (trial excluded).
        startedAt: anchor,
        periodEnd: sub.periodEnd,
        now: input.now,
        requestedDate: input.requestedDate,
      });
      const scheduled = {
        stripeAction: "set_cancel_at_date" as const,
        contractEndAt: at,
        cancelAt: at,
      };
      if (input.kind === "extraordinary")
        return review("extraordinary", scheduled);
      // Unused full months are refunded — calculated for ops, never executed.
      return review("yearly_refund_due", {
        ...scheduled,
        refundReviewRequired: true,
      });
    }
    const scheduled = scheduleOrdinaryEnd(sub, input.requestedDate);
    if (input.kind === "extraordinary") {
      // Fallback: without a valid important reason the contract ends at the
      // earliest ordinary date — schedule that now, ops reviews the reason.
      return review("extraordinary", scheduled);
    }
    return {
      status: "processed",
      reviewReason: null,
      refundReviewRequired: false,
      ...scheduled,
    };
  }

  // withdraw — always accepted; window only steers automation.
  if (match.role === "none") return review("no_match");
  if (match.role === "member") return review("non_owner");
  if (match.ambiguous) return review("ambiguous_household");
  if (input.windowStatus === "outside_window") return review("outside_window");
  if (input.windowStatus !== "within") return review("window_unknown");
  if (match.paymentMethod === "btcpay" && !match.subscription) {
    return review("bitcoin_plan", { refundReviewRequired: true });
  }
  const sub = match.subscription;
  if (!isLiveStripeSubscription(sub)) return review("no_active_subscription");
  return review("refund_due", {
    stripeAction: "cancel_immediately",
    refundReviewRequired: true,
    contractEndAt: input.now,
  });
}
