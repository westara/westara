import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";

import {
  normalizeStripeAccountMode,
  readStripeWebhookSecrets,
  resolveStripeModeConfig,
  type StripeAccountMode,
  type StripeModeConfig,
  StripeModeNotConfiguredError,
  type StripeWebhookSecrets,
} from "@/lib/billing/stripe-mode-shared";
import { getDeploymentMode } from "@/lib/deployment/mode";
import { logger } from "@/lib/logger";
import {
  getPlatformRuntimeSettingsMeta,
  peekPlatformRuntimeSettings,
} from "@/lib/ops/platform-runtime-settings";

export {
  livemodeMatchesStripeAccountMode,
  requireStripePublishableKey,
  STRIPE_MODE_ENV,
  StripeModeConfigError,
  StripeModeNotConfiguredError,
  StripeWebhookVerifyError,
  selectStripeWebhookEvent,
} from "@/lib/billing/stripe-mode-shared";
export type { StripeAccountMode, StripeModeConfig, StripeWebhookSecrets };

const STRIPE_ACCOUNT_MODE_ENV = "STRIPE_ACCOUNT_MODE";

/** One mode for the current checkout, portal, or webhook handling. */
const pinnedStripeMode = new AsyncLocalStorage<StripeAccountMode>();

let loggedNotConfigured = false;
let loggedIgnoredEnv = false;

/** Scope later reads to `mode` so a settings refresh cannot switch accounts. */
export function runWithPinnedStripeAccountMode<T>(
  mode: StripeAccountMode,
  fn: () => Promise<T>,
): Promise<T> {
  return pinnedStripeMode.run(mode, fn);
}

/** Vitest isolation. Production logs each failure once per process. */
export function resetStripeModeResolutionLogsForTests(): void {
  loggedNotConfigured = false;
  loggedIgnoredEnv = false;
}

/** Thrown when a resolver runs before the platform settings cache is loaded. */
export class StripeModeNotLoadedError extends Error {
  readonly code = "STRIPE_MODE_NOT_LOADED" as const;

  constructor() {
    super("STRIPE_MODE_NOT_LOADED");
    this.name = "StripeModeNotLoadedError";
  }
}

function envStripeAccountMode(): StripeAccountMode | null {
  const raw = process.env[STRIPE_ACCOUNT_MODE_ENV];
  if (typeof raw !== "string" || raw.trim() === "") return null;
  const mode = normalizeStripeAccountMode(raw.trim());
  if (mode) return mode;
  if (!loggedIgnoredEnv) {
    loggedIgnoredEnv = true;
    logger.error("billing.stripe_mode.env_ignored", {
      message:
        "STRIPE_ACCOUNT_MODE is not live or sandbox. Ignoring it. Refusing to assume live.",
    });
  }
  return null;
}

function failStripeModeNotConfigured(): never {
  if (!loggedNotConfigured) {
    loggedNotConfigured = true;
    logger.error("billing.stripe_mode.not_configured", {
      code: "STRIPE_MODE_NOT_CONFIGURED",
      message:
        "Stripe account mode is not configured. Set billing.stripeMode to live or sandbox, or set STRIPE_ACCOUNT_MODE to live or sandbox. Refusing to assume live.",
    });
  }
  throw new StripeModeNotConfiguredError();
}

/**
 * Stored row (`live` or `sandbox`), else `STRIPE_ACCOUNT_MODE`.
 * An empty cache throws. A missing mode throws. Live is never the fallback.
 */
export function readStripeAccountMode(): StripeAccountMode {
  const pinned = pinnedStripeMode.getStore();
  if (pinned) return pinned;
  const settings = peekPlatformRuntimeSettings();
  if (!settings) throw new StripeModeNotLoadedError();
  const stored = normalizeStripeAccountMode(settings.billing.stripeMode);
  if (stored) return stored;
  return envStripeAccountMode() ?? failStripeModeNotConfigured();
}

/**
 * Load platform settings, then read the mode. Compares `updated_at` so another
 * instance's write is visible inside the settings TTL. A pinned checkout
 * returns that mode and does not read again.
 */
export async function resolveStripeAccountMode(): Promise<StripeAccountMode> {
  const pinned = pinnedStripeMode.getStore();
  if (pinned) return pinned;
  await getPlatformRuntimeSettingsMeta({ stripeFreshness: true });
  return readStripeAccountMode();
}

/**
 * Resolve once, then keep that mode for every read inside `fn`.
 * Checkout, portal, and donation use this so a flip mid-request cannot mix
 * the secret key, price ids, and stored customer id.
 */
export async function withConsistentStripeAccountMode<T>(
  fn: (mode: StripeAccountMode) => Promise<T>,
): Promise<T> {
  const pinned = pinnedStripeMode.getStore();
  if (pinned) return fn(pinned);
  const mode = await resolveStripeAccountMode();
  return pinnedStripeMode.run(mode, () => fn(mode));
}

function deployment(): "saas" | "sovereign" {
  return getDeploymentMode() === "sovereign" ? "sovereign" : "saas";
}

export function readStripeModeWebhookSecrets(): StripeWebhookSecrets {
  return readStripeWebhookSecrets(process.env, deployment());
}

/**
 * Active mode's keys and prices. Missing secret fails closed — the other
 * mode's key is never returned.
 */
export function getStripeMode(
  mode: StripeAccountMode = readStripeAccountMode(),
): StripeModeConfig {
  return resolveStripeModeConfig({
    mode,
    env: process.env,
    deployment: deployment(),
  });
}
