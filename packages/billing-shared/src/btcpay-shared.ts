import {
  buildBitcoinQrPayload,
  buildLightningQrPayload,
  stripUriScheme,
} from "./crypto-donations-shared";

/** Client-safe BTCPay / Bitcoin payment rail types and helpers. */

/** sessionStorage key for the in-flight checkout invoice (resume after Back). */
export const BTCPAY_PENDING_INVOICE_STORAGE_KEY =
  "captain.billing.btcpay.invoice";

export const BILLING_PAYMENT_METHODS = ["stripe", "btcpay"] as const;
export type BillingPaymentMethod = (typeof BILLING_PAYMENT_METHODS)[number];

export function isBillingPaymentMethod(
  value: string | null | undefined,
): value is BillingPaymentMethod {
  return value === "stripe" || value === "btcpay";
}

export const BTCPAY_INVOICE_STATUSES = [
  "pending",
  "processing",
  "settled",
  "expired",
  "invalid",
] as const;
export type BtcpayInvoiceStatus = (typeof BTCPAY_INVOICE_STATUSES)[number];

export function isBtcpayInvoiceStatus(
  value: string | null | undefined,
): value is BtcpayInvoiceStatus {
  return (
    value === "pending" ||
    value === "processing" ||
    value === "settled" ||
    value === "expired" ||
    value === "invalid"
  );
}

export const BTCPAY_INVOICE_KINDS = [
  "checkout",
  "renewal",
  "plan_change",
] as const;
export type BtcpayInvoiceKind = (typeof BTCPAY_INVOICE_KINDS)[number];

/** BTCPay Greenfield webhook types we act on. */
export const BTCPAY_WEBHOOK_TYPES = {
  invoiceSettled: "InvoiceSettled",
  invoicePaymentSettled: "InvoicePaymentSettled",
  invoiceExpired: "InvoiceExpired",
  invoiceInvalid: "InvoiceInvalid",
  invoiceProcessing: "InvoiceProcessing",
  invoiceReceivedPayment: "InvoiceReceivedPayment",
} as const;

export type BtcpayWebhookType =
  (typeof BTCPAY_WEBHOOK_TYPES)[keyof typeof BTCPAY_WEBHOOK_TYPES];

export function isBtcpaySettledWebhookType(type: string): boolean {
  return (
    type === BTCPAY_WEBHOOK_TYPES.invoiceSettled ||
    type === BTCPAY_WEBHOOK_TYPES.invoicePaymentSettled
  );
}

export function isBtcpayFailedWebhookType(type: string): boolean {
  return (
    type === BTCPAY_WEBHOOK_TYPES.invoiceExpired ||
    type === BTCPAY_WEBHOOK_TYPES.invoiceInvalid
  );
}

/** Map BTCPay invoice status strings into our attempt status. */
export function mapBtcpayRemoteStatus(
  remote: string | null | undefined,
): BtcpayInvoiceStatus {
  const normalized = (remote ?? "").trim().toLowerCase();
  if (normalized === "settled" || normalized === "complete") return "settled";
  if (normalized === "expired") return "expired";
  if (normalized === "invalid") return "invalid";
  if (
    normalized === "processing" ||
    normalized === "paid" ||
    normalized === "confirmed"
  ) {
    return "processing";
  }
  return "pending";
}

/** EUR amount string for Greenfield (e.g. "12.99"). */
export function formatBtcpayAmountEur(euros: number): string {
  if (!Number.isFinite(euros) || euros <= 0) {
    throw new Error("INVALID_BTCPAY_AMOUNT");
  }
  return euros.toFixed(2);
}

export function eurosToCents(euros: number): number {
  if (!Number.isFinite(euros) || euros <= 0) {
    throw new Error("INVALID_BTCPAY_AMOUNT");
  }
  return Math.round(euros * 100);
}

export function addPeriodDays(from: Date, days: number): Date {
  const next = new Date(from.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

/** Skip periods that ended more than this many days ago (stale renewals). */
export const BTCPAY_RENEWAL_LOOKBACK_DAYS = 14;

/** Inclusive floor/horizon for BTCPay renewal candidate selection. */
export function btcpayRenewalPeriodWindow(input: {
  now: Date;
  leadDays: number;
}): { floor: Date; horizon: Date } {
  return {
    floor: addPeriodDays(input.now, -BTCPAY_RENEWAL_LOOKBACK_DAYS),
    horizon: addPeriodDays(input.now, input.leadDays),
  };
}

/**
 * Next period end after a successful payment.
 * Extends from the later of now and the prior period end (no double-count overlap).
 */
export function nextSubscriptionPeriodEnd(input: {
  now?: Date;
  priorPeriodEnd?: Date | null;
  periodDays: number;
}): Date {
  const now = input.now ?? new Date();
  const prior = input.priorPeriodEnd;
  const base = prior && prior.getTime() > now.getTime() ? prior : now;
  return addPeriodDays(base, input.periodDays);
}

export type BtcpayCheckoutPublicStatus = {
  invoiceId: string;
  status: BtcpayInvoiceStatus;
  planId: string;
  checkoutUrl: string | null;
  amountCents: number;
  currency: string;
  settled: boolean;
  failed: boolean;
};

export const BTCPAY_CHECKOUT_METHOD_KINDS = ["lightning", "onchain"] as const;
export type BtcpayCheckoutPaymentMethodKind =
  (typeof BTCPAY_CHECKOUT_METHOD_KINDS)[number];

/** Locale-neutral payment rail for the in-app Bitcoin pay surface. */
export type BtcpayCheckoutPaymentMethod = {
  kind: BtcpayCheckoutPaymentMethodKind;
  paymentLink: string;
  destination: string;
  amountCrypto: string | null;
  cryptoCode: string;
};

export type BtcpayCheckoutPaymentView = BtcpayCheckoutPublicStatus & {
  methods: BtcpayCheckoutPaymentMethod[];
};

function firstNonEmptyString(
  raw: Record<string, unknown>,
  keys: readonly string[],
): string {
  for (const key of keys) {
    const value = raw[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

/**
 * Classify a Greenfield payment-method row (v1 `paymentMethod` or v2
 * `paymentMethodId`). Returns null for Liquid / unknown rails.
 */
export function inferBtcpayPaymentMethodKind(
  raw: Record<string, unknown>,
): BtcpayCheckoutPaymentMethodKind | null {
  const paymentMethodId = firstNonEmptyString(raw, [
    "paymentMethodId",
    "paymentMethod",
  ]);
  const paymentLink = firstNonEmptyString(raw, ["paymentLink"]);
  const destination = firstNonEmptyString(raw, ["destination"]);
  const hay = `${paymentMethodId} ${paymentLink}`.toLowerCase();

  if (
    hay.includes("lbtc") ||
    hay.includes("liquid") ||
    paymentLink.toLowerCase().startsWith("liquid")
  ) {
    return null;
  }

  if (
    hay.includes("lightning") ||
    hay.includes("-ln") ||
    paymentLink.toLowerCase().startsWith("lightning:") ||
    /^ln(bc|tb|bcrt)/i.test(destination)
  ) {
    return "lightning";
  }

  if (
    hay.includes("chain") ||
    paymentLink.toLowerCase().startsWith("bitcoin:") ||
    /^(bc1|tb1|bcrt1|[13])/i.test(destination) ||
    paymentMethodId.toUpperCase() === "BTC"
  ) {
    return "onchain";
  }

  return null;
}

/** Collapse a long on-chain address or Lightning invoice for display. */
export function shortenBtcpayDestination(
  value: string,
  options?: { head?: number; tail?: number },
): string {
  const trimmed = value.trim();
  const head = options?.head ?? 16;
  const tail = options?.tail ?? 12;
  if (head < 1 || tail < 1) return trimmed;
  if (trimmed.length <= head + tail + 1) return trimmed;
  return `${trimmed.slice(0, head)}…${trimmed.slice(-tail)}`;
}

/** Greenfield sometimes returns a bare array, sometimes `{ paymentMethods }`. */
export function unwrapBtcpayPaymentMethodsPayload(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === "object" && "paymentMethods" in raw) {
    const inner = (raw as { paymentMethods?: unknown }).paymentMethods;
    if (Array.isArray(inner)) return inner;
  }
  return [];
}

export function collectInactiveBtcpayPaymentMethodIds(raw: unknown): string[] {
  const ids: string[] = [];
  for (const item of unwrapBtcpayPaymentMethodsPayload(raw)) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    if (rec.activated !== false) continue;
    if (!inferBtcpayPaymentMethodKind(rec)) continue;
    const id = firstNonEmptyString(rec, ["paymentMethodId", "paymentMethod"]);
    if (id) ids.push(id);
  }
  return ids;
}

/** On-chain copy must keep the BIP21 amount; Lightning paste wants the bolt11. */
export function copyPayloadForBtcpayMethod(
  method: BtcpayCheckoutPaymentMethod,
): string {
  if (method.kind === "onchain") {
    return method.paymentLink || method.destination;
  }
  return method.destination || method.paymentLink;
}

/**
 * Map Greenfield `GET …/invoices/{id}/payment-methods` into locale-neutral
 * rails for the in-app pay surface. Lightning first; one row per kind.
 */
export function mapBtcpayPaymentMethods(
  raw: unknown,
): BtcpayCheckoutPaymentMethod[] {
  const rows = unwrapBtcpayPaymentMethodsPayload(raw);
  if (rows.length === 0) return [];

  const mapped: BtcpayCheckoutPaymentMethod[] = [];
  const seen = new Set<BtcpayCheckoutPaymentMethodKind>();

  for (const item of rows) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    if (rec.activated === false) continue;

    const kind = inferBtcpayPaymentMethodKind(rec);
    if (!kind || seen.has(kind)) continue;

    const paymentLinkRaw = firstNonEmptyString(rec, ["paymentLink"]);
    const destinationRaw = firstNonEmptyString(rec, ["destination"]);
    const destination = destinationRaw || stripUriScheme(paymentLinkRaw);
    if (!destination && !paymentLinkRaw) continue;

    const paymentLink =
      paymentLinkRaw ||
      (kind === "lightning"
        ? buildLightningQrPayload(destination)
        : buildBitcoinQrPayload(destination));

    mapped.push({
      kind,
      paymentLink,
      destination: destination || stripUriScheme(paymentLink),
      amountCrypto: firstNonEmptyString(rec, ["due", "amount"]) || null,
      cryptoCode: firstNonEmptyString(rec, ["cryptoCode", "currency"]) || "BTC",
    });
    seen.add(kind);
  }

  mapped.sort((a, b) => {
    if (a.kind === b.kind) return 0;
    return a.kind === "lightning" ? -1 : 1;
  });
  return mapped;
}

/**
 * True when Greenfield invoice status means money is final for fulfillment.
 * Only `Settled` / `Complete` — not `Confirmed`/`Processing` (on-chain may still
 * need more confirmations per store settings). See BTCPay invoice states.
 */
export function isBtcpayRemoteSettledStatus(
  remote: string | null | undefined,
): boolean {
  const normalized = (remote ?? "").trim().toLowerCase();
  return normalized === "settled" || normalized === "complete";
}

/**
 * Defense in depth: remote Greenfield invoice must match our pending attempt
 * before Domain activates entitlements.
 * Requires amount + currency when a remote invoice is present.
 */
export function btcpayInvoiceMatchesAttempt(input: {
  remoteAmount: string | null | undefined;
  remoteCurrency: string | null | undefined;
  remoteStatus?: string | null | undefined;
  remoteMetadata: Record<string, unknown> | null | undefined;
  expectedAmountCents: number;
  expectedCurrency: string;
  expectedHouseholdId: string;
  expectedPlanId: string;
  /** When true, remote status must be settled/complete. */
  requireSettledStatus?: boolean;
}): { ok: true } | { ok: false; reason: string } {
  if (input.requireSettledStatus !== false) {
    if (!isBtcpayRemoteSettledStatus(input.remoteStatus)) {
      // Not settled yet — caller should treat as retryable if status is processing.
      return { ok: false, reason: "NOT_SETTLED" };
    }
  }

  const currency = (input.remoteCurrency ?? "").trim().toUpperCase();
  const expectedCurrency = input.expectedCurrency.trim().toUpperCase();
  if (!currency) {
    return { ok: false, reason: "CURRENCY_MISSING" };
  }
  if (currency !== expectedCurrency) {
    return { ok: false, reason: "CURRENCY_MISMATCH" };
  }

  const rawAmount = input.remoteAmount?.trim();
  if (!rawAmount) {
    return { ok: false, reason: "AMOUNT_MISSING" };
  }
  const euros = Number.parseFloat(rawAmount);
  if (!Number.isFinite(euros)) {
    return { ok: false, reason: "AMOUNT_UNPARSEABLE" };
  }
  const remoteCents = Math.round(euros * 100);
  if (remoteCents !== input.expectedAmountCents) {
    return { ok: false, reason: "AMOUNT_MISMATCH" };
  }

  const meta = input.remoteMetadata ?? {};
  const householdId =
    typeof meta.household_id === "string" ? meta.household_id.trim() : "";
  if (householdId && householdId !== input.expectedHouseholdId) {
    return { ok: false, reason: "HOUSEHOLD_MISMATCH" };
  }
  const planId =
    typeof meta.target_plan_id === "string" ? meta.target_plan_id.trim() : "";
  if (planId && planId !== input.expectedPlanId) {
    return { ok: false, reason: "PLAN_MISMATCH" };
  }

  return { ok: true };
}

/** Reasons that should release the webhook claim and retry later. */
export function isBtcpayVerifyRetryableReason(reason: string): boolean {
  return (
    reason === "NOT_SETTLED" ||
    reason === "AMOUNT_MISSING" ||
    reason === "CURRENCY_MISSING" ||
    reason === "VERIFY_FETCH_FAILED"
  );
}

/** Default grace days after period end before past_due / free. */
export const BTCPAY_DEFAULT_GRACE_DAYS = 3;

export function btcpayGraceDeadline(input: {
  periodEnd: Date;
  graceDays?: number;
  now?: Date;
}): {
  pastDueAt: Date;
  expireAt: Date;
  isPastDue: boolean;
  isExpired: boolean;
} {
  const grace = input.graceDays ?? BTCPAY_DEFAULT_GRACE_DAYS;
  const now = input.now ?? new Date();
  const pastDueAt = addPeriodDays(input.periodEnd, grace);
  const expireAt = addPeriodDays(pastDueAt, grace);
  return {
    pastDueAt,
    expireAt,
    isPastDue: now.getTime() >= pastDueAt.getTime(),
    isExpired: now.getTime() >= expireAt.getTime(),
  };
}
