/** Client-safe Ops tenant payment timeline — no vendor SDKs. */

export const OPS_TENANT_PAYMENT_KINDS = [
  "stripe_invoice",
  "btcpay_invoice",
  "withdrawal_consent",
] as const;

export type OpsTenantPaymentKind = (typeof OPS_TENANT_PAYMENT_KINDS)[number];

export type OpsTenantPaymentEvent = {
  id: string;
  kind: OpsTenantPaymentKind;
  at: string;
  title: string;
  detail: string;
  status: string | null;
  amountLabel: string | null;
  href: string | null;
};

export type OpsTenantPaymentsSnapshot = {
  householdId: string;
  events: OpsTenantPaymentEvent[];
  stripeError: string | null;
};

export function formatOpsMoneyCents(
  amountCents: number | null | undefined,
  currency: string | null | undefined,
): string | null {
  if (amountCents == null || !Number.isFinite(amountCents)) return null;
  const code = (currency ?? "EUR").trim().toUpperCase() || "EUR";
  const amount = amountCents / 100;
  try {
    return new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency: code,
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${code}`;
  }
}

export function mergeOpsPaymentEvents(
  events: readonly OpsTenantPaymentEvent[],
  limit = 30,
): OpsTenantPaymentEvent[] {
  return [...events]
    .sort((a, b) => {
      const byTime = Date.parse(b.at) - Date.parse(a.at);
      if (byTime !== 0) return byTime;
      return a.id.localeCompare(b.id);
    })
    .slice(0, limit);
}

export function mapStripeInvoiceToOpsEvent(input: {
  id: string;
  createdUnix: number;
  status: string | null;
  amountPaidCents: number | null;
  amountDueCents: number | null;
  currency: string | null;
  billingReason: string | null;
  href: string | null;
}): OpsTenantPaymentEvent {
  const paid = input.amountPaidCents ?? 0;
  const amountLabel =
    paid > 0
      ? formatOpsMoneyCents(paid, input.currency)
      : formatOpsMoneyCents(input.amountDueCents, input.currency);
  const reason = input.billingReason?.replaceAll("_", " ") ?? "invoice";
  return {
    id: `stripe:${input.id}`,
    kind: "stripe_invoice",
    at: new Date(input.createdUnix * 1000).toISOString(),
    title: "Card invoice",
    detail: reason,
    status: input.status,
    amountLabel,
    href: input.href,
  };
}

export function mapBtcpayInvoiceToOpsEvent(input: {
  id: string;
  btcpayInvoiceId: string;
  createdAt: Date | string;
  status: string;
  kind: string;
  planId: string;
  amountCents: number;
  currency: string;
  href: string | null;
}): OpsTenantPaymentEvent {
  const kindLabel =
    input.kind === "renewal"
      ? "renewal"
      : input.kind === "plan_change"
        ? "plan change"
        : "checkout";
  return {
    id: `btcpay:${input.id}`,
    kind: "btcpay_invoice",
    at:
      input.createdAt instanceof Date
        ? input.createdAt.toISOString()
        : input.createdAt,
    title: `Bitcoin ${kindLabel}`,
    detail: input.planId,
    status: input.status,
    amountLabel: formatOpsMoneyCents(input.amountCents, input.currency),
    href: input.href,
  };
}

export function mapWithdrawalConsentToOpsEvent(input: {
  id: string | number;
  createdAt: Date | string;
  planId: string | null;
  paymentMethod: string | null;
  mode: string | null;
}): OpsTenantPaymentEvent {
  const rail =
    input.paymentMethod === "btcpay"
      ? "Bitcoin"
      : input.paymentMethod === "stripe"
        ? "Card"
        : "Unknown rail";
  const mode = input.mode === "upgraded" ? "in-app change" : "checkout";
  return {
    id: `consent:${input.id}`,
    kind: "withdrawal_consent",
    at:
      input.createdAt instanceof Date
        ? input.createdAt.toISOString()
        : input.createdAt,
    title: "Withdrawal consent",
    detail: [rail, input.planId, mode].filter(Boolean).join(" · "),
    status: null,
    amountLabel: null,
    href: null,
  };
}
