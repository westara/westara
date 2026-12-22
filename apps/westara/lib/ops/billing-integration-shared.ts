/** Client-safe Stripe + BTCPay integration status for Ops — no secrets. */

export type OpsStripePriceRef = {
  label: string;
  configured: boolean;
  priceIdMasked: string | null;
};

export type OpsStripeDashboardLink = {
  label: string;
  href: string;
};

export type OpsBtcpayAmountRef = {
  label: string;
  configured: boolean;
  /** Display amount e.g. "12.99 EUR" — not a secret. */
  amountLabel: string | null;
};

export type OpsBtcpayIntegrationSlice = {
  /**
   * Fully ready for customer checkout (enabled + credentials + amounts).
   * False when kill switch is off even if secrets remain set.
   */
  configured: boolean;
  /** `BTCPAY_ENABLED` kill switch (default true when unset). */
  enabled: boolean;
  /** Base URL set (host only is fine for operators). */
  baseUrlConfigured: boolean;
  storeIdConfigured: boolean;
  apiKeyConfigured: boolean;
  webhookSecretConfigured: boolean;
  webhookEndpointUrl: string;
  /** Public store console when base URL is known. */
  storeDashboardUrl: string | null;
  periodDays: number;
  renewalLeadDays: number;
  amounts: OpsBtcpayAmountRef[];
  lastWebhookProcessedAt: string | null;
  lastWebhookEventType: string | null;
  /** Aggregate pending/processing invoices — no tenant PII. */
  openInvoiceCount: number;
};

export type OpsBillingIntegrationReport = {
  generatedAt: string;
  deploymentMode: "saas" | "sovereign";
  /** Stored row, else STRIPE_ACCOUNT_MODE. Null when neither names a mode. */
  stripeAccountMode: "live" | "sandbox" | null;
  /**
   * Prefix of the secret for the selected mode. `test` on a live mode means
   * STRIPE_SECRET_KEY is a test key, not that the mode is sandbox.
   */
  stripeSecretClass: "live" | "test" | "unknown" | "missing";
  /** Super-admin may flip the mode. Everyone else sees the badge only. */
  canSwitchStripeMode: boolean;
  stripeConfigured: boolean;
  /** True only when `stripeSecretClass` is `test`. Dashboard links use this. */
  stripeTestMode: boolean;
  subscriptionsEnabled: boolean;
  donationStripeEnabled: boolean;
  webhookSecretConfigured: boolean;
  webhookEndpointUrl: string;
  saasTrialDays: number;
  saasPrices: OpsStripePriceRef[];
  donationPrices: OpsStripePriceRef[];
  lastWebhookProcessedAt: string | null;
  lastWebhookEventType: string | null;
  dashboardLinks: OpsStripeDashboardLink[];
  /** Bitcoin / Lightning rail (BTCPay + Blink). */
  btcpay: OpsBtcpayIntegrationSlice;
};

/** Mask Stripe price IDs for operator display — never expose full secrets. */
export function maskStripePriceId(
  priceId: string | null | undefined,
): string | null {
  const trimmed = priceId?.trim();
  if (!trimmed) return null;
  if (trimmed.length <= 12) return trimmed;
  return `${trimmed.slice(0, 8)}…${trimmed.slice(-4)}`;
}

export function formatOpsBooleanFlag(enabled: boolean): string {
  return enabled ? "Enabled" : "Disabled";
}

/** One sentence for the Stripe card. Mode and secret prefix stay separate. */
export function stripeModeSecretLine(
  mode: "live" | "sandbox",
  secretClass: OpsBillingIntegrationReport["stripeSecretClass"],
): string {
  const modeWord = mode === "live" ? "Live" : "Sandbox";
  const env = mode === "live" ? "STRIPE_SECRET_KEY" : "STRIPE_TEST_SECRET_KEY";
  const secretWord =
    secretClass === "live"
      ? "a live secret"
      : secretClass === "test"
        ? "a test secret"
        : secretClass === "missing"
          ? "unset"
          : "an unrecognised secret";
  return `${modeWord} mode. ${env} is ${secretWord}.`;
}

/** Format EUR amount for Ops display. */
export function formatOpsBtcpayAmountLabel(
  euros: number | null | undefined,
): string | null {
  if (euros == null || !Number.isFinite(euros) || euros <= 0) return null;
  return `${euros.toFixed(2)} EUR`;
}

/**
 * Combined rails readiness for cockpit / health chips.
 * Stripe optional if BTCPay fully ready (and vice versa) when subscriptions on.
 */
export function billingRailsReadiness(input: {
  subscriptionsEnabled: boolean;
  stripeConfigured: boolean;
  stripeWebhookConfigured: boolean;
  btcpayConfigured: boolean;
  btcpayWebhookConfigured: boolean;
  btcpayAmountsConfigured: boolean;
}): {
  stripeReady: boolean;
  btcpayReady: boolean;
  anyRailReady: boolean;
  detail: string;
} {
  const stripeReady = input.stripeConfigured && input.stripeWebhookConfigured;
  const btcpayReady =
    input.btcpayConfigured &&
    input.btcpayWebhookConfigured &&
    input.btcpayAmountsConfigured;

  if (!input.subscriptionsEnabled) {
    return {
      stripeReady,
      btcpayReady,
      anyRailReady: stripeReady || btcpayReady,
      detail: "Subscriptions standby",
    };
  }

  const rails: string[] = [];
  if (stripeReady) rails.push("Card");
  if (btcpayReady) rails.push("Bitcoin");
  if (rails.length === 0) {
    return {
      stripeReady: false,
      btcpayReady: false,
      anyRailReady: false,
      detail: "No payment rail ready",
    };
  }
  return {
    stripeReady,
    btcpayReady,
    anyRailReady: true,
    detail: `${rails.join(" + ")} ready`,
  };
}

export type OpsStripeTip = {
  id: string;
  severity: "info" | "warn" | "action";
  title: string;
  detail: string;
};

const RAIL_TIP_RANK = { action: 0, warn: 1, info: 2 } as const;

function sortRailTips(tips: readonly OpsStripeTip[]): OpsStripeTip[] {
  return tips.toSorted((a, b) => {
    const delta = RAIL_TIP_RANK[a.severity] - RAIL_TIP_RANK[b.severity];
    if (delta !== 0) return delta;
    return a.id.localeCompare(b.id);
  });
}

export function pickStripeNextAction(
  tips: readonly OpsStripeTip[],
): OpsStripeTip | null {
  return (
    tips.find((t) => t.severity === "action") ??
    tips.find((t) => t.severity === "warn") ??
    null
  );
}

export function buildStripeOpsTips(
  report: OpsBillingIntegrationReport,
): OpsStripeTip[] {
  const tips: OpsStripeTip[] = [];
  const pricesMissing = report.saasPrices.some((p) => !p.configured);

  if (report.subscriptionsEnabled && !report.stripeConfigured) {
    tips.push({
      id: "stripe-keys-missing",
      severity: "action",
      title: "Subscriptions are on without Stripe keys",
      detail:
        "Set the secret key for the selected Stripe mode. Sandbox uses STRIPE_TEST_SECRET_KEY. Live uses STRIPE_SECRET_KEY. A flip does not redeploy.",
    });
  }

  if (report.stripeConfigured && !report.webhookSecretConfigured) {
    tips.push({
      id: "stripe-webhook-missing",
      severity: "action",
      title: "Stripe webhook secret is unset",
      detail:
        "Checkout can take payment but entitlements will not flip. Set STRIPE_WEBHOOK_SECRET for live, or STRIPE_TEST_WEBHOOK_SECRET for sandbox.",
    });
  }

  if (report.stripeConfigured && pricesMissing) {
    tips.push({
      id: "stripe-prices-missing",
      severity: "warn",
      title: "One or more SaaS price IDs are unset",
      detail: "Catalog IDs stay in Vercel. Checkout for that Tarif will fail.",
    });
  }

  if (
    report.stripeAccountMode === "live" &&
    report.stripeSecretClass === "test"
  ) {
    tips.push({
      id: "stripe-live-holds-test-key",
      severity: "warn",
      title: "Live mode is using a test key",
      detail:
        "The mode is live. STRIPE_SECRET_KEY is a Stripe test secret, so charges stay on the test account. Put a live secret in that variable, or switch the mode to sandbox.",
    });
  }

  if (
    report.stripeAccountMode === "sandbox" &&
    report.stripeSecretClass === "live"
  ) {
    tips.push({
      id: "stripe-sandbox-holds-live-key",
      severity: "action",
      title: "Sandbox mode is using a live key",
      detail:
        "The mode is sandbox, but STRIPE_TEST_SECRET_KEY is a live secret. Replace it with a test secret before checkout.",
    });
  }

  if (
    report.stripeAccountMode === "sandbox" &&
    report.stripeSecretClass === "test"
  ) {
    tips.push({
      id: "stripe-sandbox-selected",
      severity: "warn",
      title: "Stripe mode is sandbox",
      detail:
        "Checkout uses the sandbox secret. This is not the live account. Switch to live before production charges.",
    });
  }

  if (
    report.subscriptionsEnabled &&
    report.stripeConfigured &&
    report.webhookSecretConfigured &&
    !report.lastWebhookProcessedAt
  ) {
    tips.push({
      id: "stripe-no-webhook-yet",
      severity: "warn",
      title: "No Stripe webhook processed yet",
      detail:
        "Confirm the endpoint URL in Stripe Dashboard points at this deployment.",
    });
  }

  if (!report.subscriptionsEnabled) {
    tips.push({
      id: "subscriptions-standby",
      severity: "info",
      title: "Subscriptions are on standby",
      detail: "Soft flag is off. Keys can stay set. Captains cannot buy.",
    });
  }

  return sortRailTips(tips);
}

/**
 * Bitcoin-tab findings. Rail off is quiet: secrets may stay unset.
 * Host probe failures stay on the reachability rows, not here.
 */
export function buildBtcpayOpsTips(
  btcpay: OpsBtcpayIntegrationSlice,
): OpsStripeTip[] {
  if (!btcpay.enabled) return [];

  const tips: OpsStripeTip[] = [];
  const missing: string[] = [];
  if (!btcpay.baseUrlConfigured) missing.push("BTCPAY_URL");
  if (!btcpay.storeIdConfigured) missing.push("BTCPAY_STORE_ID");
  if (!btcpay.apiKeyConfigured) missing.push("BTCPAY_API_KEY");
  if (missing.length > 0) {
    tips.push({
      id: "btcpay-secrets-missing",
      severity: "action",
      title: "BTCPay rail is on without checkout secrets",
      detail: `Set ${missing.join(", ")} and redeploy.`,
    });
  }

  if (!btcpay.webhookSecretConfigured) {
    tips.push({
      id: "btcpay-webhook-missing",
      severity: "action",
      title: "BTCPay webhook secret is unset",
      detail:
        "Invoices can be paid but entitlements will not flip. Set BTCPAY_WEBHOOK_SECRET.",
    });
  }

  const amountsReady =
    btcpay.amounts.length > 0 && btcpay.amounts.every((row) => row.configured);
  if (!amountsReady) {
    tips.push({
      id: "btcpay-amounts-missing",
      severity: "warn",
      title: "List EUR is unset",
      detail:
        "Solo and Family amounts are the policy above. Checkout needs both.",
    });
  }

  const wired =
    btcpay.baseUrlConfigured &&
    btcpay.storeIdConfigured &&
    btcpay.apiKeyConfigured &&
    btcpay.webhookSecretConfigured &&
    amountsReady;
  if (wired && !btcpay.lastWebhookProcessedAt) {
    tips.push({
      id: "btcpay-no-webhook-yet",
      severity: "warn",
      title: "No BTCPay webhook processed yet",
      detail: "Confirm the store webhook points at this deployment.",
    });
  }

  return sortRailTips(tips);
}

/** Build BTCPay invoice admin URL when base URL is configured. */
export function buildBtcpayInvoiceUrl(
  baseUrl: string | null | undefined,
  invoiceId: string | null | undefined,
): string | null {
  const base = baseUrl?.trim().replace(/\/$/, "");
  const id = invoiceId?.trim();
  if (!base || !id) return null;
  return `${base}/invoices/${encodeURIComponent(id)}`;
}
