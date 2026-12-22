/**
 * Pure Stripe account-mode resolution. No env reads, no secrets in errors
 * beyond the variable names that are missing.
 */

export const STRIPE_ACCOUNT_MODES = ["live", "sandbox"] as const;

export type StripeAccountMode = (typeof STRIPE_ACCOUNT_MODES)[number];

export type StripeModePrices = {
  pro: string | null;
  family: string | null;
  donationOneTime: string | null;
  donationRecurring: string | null;
};

export type StripeModeConfig = {
  mode: StripeAccountMode;
  secretKey: string;
  publishableKey: string | null;
  webhookSecret: string | null;
  prices: StripeModePrices;
};

/** Env var names for one account mode. Values stay in the process environment. */
export const STRIPE_MODE_ENV = {
  live: {
    secretKey: "STRIPE_SECRET_KEY",
    publishableKey: "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
    webhookSecret: "STRIPE_WEBHOOK_SECRET",
    donationWebhookSecret: "STRIPE_DONATION_WEBHOOK_SECRET",
    pricePro: "STRIPE_PRICE_SAAS_PRO",
    priceFamily: "STRIPE_PRICE_SAAS_FAMILY",
    donationOneTime: "STRIPE_DONATION_PRICE_ONETIME",
    donationRecurring: "STRIPE_DONATION_PRICE_RECURRING",
  },
  sandbox: {
    secretKey: "STRIPE_TEST_SECRET_KEY",
    publishableKey: "NEXT_PUBLIC_STRIPE_TEST_PUBLISHABLE_KEY",
    webhookSecret: "STRIPE_TEST_WEBHOOK_SECRET",
    donationWebhookSecret: "STRIPE_TEST_DONATION_WEBHOOK_SECRET",
    pricePro: "STRIPE_TEST_PRICE_SAAS_PRO",
    priceFamily: "STRIPE_TEST_PRICE_SAAS_FAMILY",
    donationOneTime: "STRIPE_TEST_DONATION_PRICE_ONETIME",
    donationRecurring: "STRIPE_TEST_DONATION_PRICE_RECURRING",
  },
} as const;

/**
 * Public live Stripe price ids (not secrets). Checkout still charges the env
 * price (`STRIPE_PRICE_SAAS_PRO` / `STRIPE_PRICE_SAAS_FAMILY`). This list is
 * only a live-mode allowlist so webhook and subscription sync recognise both
 * Solo and Familie prices when env holds a single id.
 *
 * Monthly vs yearly is not known from the repo, so each id maps to a plan
 * only. Sandbox never uses this list unless the sandbox env price is the same id.
 */
export const STRIPE_LIVE_SAAS_PRICE_ALLOWLIST = [
  { priceId: "price_1UVyzs8ojNbB8k8Zg8MJtjBU", planId: "saas_pro" },
  { priceId: "price_1UVyzs8ojNbB8k8ZKWCzTMMB", planId: "saas_pro" },
  { priceId: "price_1UVz0T8ojNbB8k8ZHXZE4tgE", planId: "saas_family" },
  { priceId: "price_1UVz0T8ojNbB8k8ZIWeuVKIg", planId: "saas_family" },
] as const satisfies ReadonlyArray<{
  priceId: string;
  planId: "saas_pro" | "saas_family";
}>;

export function stripeLivePriceAllowlistForMode(
  mode: StripeAccountMode,
): Array<{ priceId: string; planId: "saas_pro" | "saas_family" }> {
  if (mode !== "live") return [];
  return STRIPE_LIVE_SAAS_PRICE_ALLOWLIST.map((row) => ({
    priceId: row.priceId,
    planId: row.planId,
  }));
}

export class StripeModeConfigError extends Error {
  readonly code = "STRIPE_MODE_KEYS_MISSING" as const;
  readonly mode: StripeAccountMode;
  readonly missing: readonly string[];

  constructor(mode: StripeAccountMode, missing: readonly string[]) {
    super(
      `Stripe ${mode} mode is not configured. Missing ${missing.join(", ")}.`,
    );
    this.name = "StripeModeConfigError";
    this.mode = mode;
    this.missing = missing;
  }
}

/**
 * Neither the stored row nor `STRIPE_ACCOUNT_MODE` named live or sandbox.
 * This is not a missing secret. It must not be treated as live.
 */
export class StripeModeNotConfiguredError extends Error {
  readonly code = "STRIPE_MODE_NOT_CONFIGURED" as const;

  constructor() {
    super("STRIPE_MODE_NOT_CONFIGURED");
    this.name = "StripeModeNotConfiguredError";
  }
}

export function isStripeAccountMode(
  value: unknown,
): value is StripeAccountMode {
  return value === "live" || value === "sandbox";
}

/**
 * Explicit "live" or "sandbox" only. Null, empty, and unknown stay absent.
 * Never infer the mode from a key prefix, and never fill a gap with live.
 */
export function normalizeStripeAccountMode(
  value: unknown,
): StripeAccountMode | null {
  return isStripeAccountMode(value) ? value : null;
}

export function otherStripeAccountMode(
  mode: StripeAccountMode,
): StripeAccountMode {
  return mode === "live" ? "sandbox" : "live";
}

/** Sandbox events are livemode false. Live events are livemode true. */
export function livemodeMatchesStripeAccountMode(
  livemode: boolean,
  mode: StripeAccountMode,
): boolean {
  return mode === "live" ? livemode : !livemode;
}

function trimEnv(env: NodeJS.ProcessEnv, name: string): string | null {
  const value = env[name]?.trim();
  return value || null;
}

export type StripeWebhookSecrets = Record<StripeAccountMode, string | null>;

/**
 * Webhook secrets for both modes. Live follows the deployment preference
 * (SaaS webhook, then donation). Sandbox uses only the sandbox secret.
 * A missing name stays null — the other mode is never substituted.
 */
export function readStripeWebhookSecrets(
  env: NodeJS.ProcessEnv,
  deployment: "saas" | "sovereign",
): StripeWebhookSecrets {
  const liveNames = STRIPE_MODE_ENV.live;
  const live =
    deployment === "sovereign"
      ? (trimEnv(env, liveNames.donationWebhookSecret) ??
        trimEnv(env, liveNames.webhookSecret))
      : (trimEnv(env, liveNames.webhookSecret) ??
        trimEnv(env, liveNames.donationWebhookSecret));
  return {
    live,
    sandbox: trimEnv(env, STRIPE_MODE_ENV.sandbox.webhookSecret),
  };
}

export type ResolveStripeModeInput = {
  mode: StripeAccountMode;
  env: NodeJS.ProcessEnv;
  deployment: "saas" | "sovereign";
};

/**
 * Keys and price ids for the selected mode. Throws when that mode's secret
 * key is absent. Does not read the other mode's variables.
 */
export function resolveStripeModeConfig(
  input: ResolveStripeModeInput,
): StripeModeConfig {
  const names = STRIPE_MODE_ENV[input.mode];
  const secretKey = trimEnv(input.env, names.secretKey);
  if (!secretKey) {
    throw new StripeModeConfigError(input.mode, [names.secretKey]);
  }
  const secrets = readStripeWebhookSecrets(input.env, input.deployment);
  return {
    mode: input.mode,
    secretKey,
    publishableKey: trimEnv(input.env, names.publishableKey),
    webhookSecret: secrets[input.mode],
    prices: {
      pro: trimEnv(input.env, names.pricePro),
      family: trimEnv(input.env, names.priceFamily),
      donationOneTime: trimEnv(input.env, names.donationOneTime),
      donationRecurring: trimEnv(input.env, names.donationRecurring),
    },
  };
}

export function requireStripePublishableKey(config: StripeModeConfig): string {
  if (config.publishableKey) return config.publishableKey;
  throw new StripeModeConfigError(config.mode, [
    STRIPE_MODE_ENV[config.mode].publishableKey,
  ]);
}

export class StripeWebhookVerifyError extends Error {
  readonly code:
    | "WEBHOOK_SECRET_NOT_CONFIGURED"
    | "STRIPE_SIGNATURE_INVALID"
    | "STRIPE_LIVEMODE_MISMATCH";

  constructor(
    code:
      | "WEBHOOK_SECRET_NOT_CONFIGURED"
      | "STRIPE_SIGNATURE_INVALID"
      | "STRIPE_LIVEMODE_MISMATCH",
  ) {
    super(code);
    this.name = "StripeWebhookVerifyError";
    this.code = code;
  }
}

/**
 * Try the active mode's webhook secret first. A verified payload is accepted
 * only when `event.livemode` matches that secret's mode. The other mode's
 * secret is accepted only when livemode matches that mode too.
 */
export function selectStripeWebhookEvent<
  T extends { livemode: boolean },
>(args: {
  activeMode: StripeAccountMode;
  secrets: StripeWebhookSecrets;
  construct: (secret: string) => T;
  isSignatureError: (error: unknown) => boolean;
}): { mode: StripeAccountMode; event: T } {
  const { activeMode, secrets, construct, isSignatureError } = args;
  const activeSecret = secrets[activeMode];

  if (activeSecret) {
    try {
      const event = construct(activeSecret);
      if (!livemodeMatchesStripeAccountMode(event.livemode, activeMode)) {
        throw new StripeWebhookVerifyError("STRIPE_LIVEMODE_MISMATCH");
      }
      return { mode: activeMode, event };
    } catch (error) {
      if (error instanceof StripeWebhookVerifyError) throw error;
      if (!isSignatureError(error)) throw error;
    }
  }

  const fallbackMode = otherStripeAccountMode(activeMode);
  const fallbackSecret = secrets[fallbackMode];
  if (fallbackSecret && fallbackSecret !== activeSecret) {
    let event: T;
    try {
      event = construct(fallbackSecret);
    } catch (error) {
      if (!isSignatureError(error)) throw error;
      event = undefined as unknown as T;
    }
    if (event) {
      if (!livemodeMatchesStripeAccountMode(event.livemode, fallbackMode)) {
        throw new StripeWebhookVerifyError("STRIPE_LIVEMODE_MISMATCH");
      }
      return { mode: fallbackMode, event };
    }
  }

  if (!activeSecret && !fallbackSecret) {
    throw new StripeWebhookVerifyError("WEBHOOK_SECRET_NOT_CONFIGURED");
  }
  throw new StripeWebhookVerifyError("STRIPE_SIGNATURE_INVALID");
}
