import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

import { config as loadEnv } from "dotenv";
import Stripe from "stripe";

const ROOT = resolve(import.meta.dirname, "..");
const ENV_LOCAL = resolve(ROOT, ".env.local");
const ARTIFACTS_DIR = resolve(ROOT, ".e2e-artifacts");
const STRIPE_E2E_ENV = resolve(ARTIFACTS_DIR, "stripe-e2e.env");
const FAMILY_PRICE_CACHE = resolve(ARTIFACTS_DIR, "stripe-family-price-id");

const PLACEHOLDER_PRICE = /^price_\.\.\.$/;

function readEnvLocalValue(key: string): string | null {
  if (!existsSync(ENV_LOCAL)) return process.env[key]?.trim() ?? null;

  const content = readFileSync(ENV_LOCAL, "utf8");
  let fromFile: string | null = null;

  for (const line of content.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      const commented = trimmed.match(new RegExp(`^#\\s*${key}=(.+)$`));
      if (commented && !fromFile) {
        fromFile = commented[1].trim();
      }
      continue;
    }
    const active = trimmed.match(new RegExp(`^${key}=(.+)$`));
    if (active) return active[1].trim();
  }

  return process.env[key]?.trim() ?? fromFile;
}

function isValidStripePriceId(value: string | null): value is string {
  return Boolean(value?.startsWith("price_") && !PLACEHOLDER_PRICE.test(value));
}

async function ensureFamilyPriceId(
  stripe: Stripe,
  configured: string | null,
): Promise<string> {
  if (isValidStripePriceId(configured)) {
    return configured;
  }

  if (existsSync(FAMILY_PRICE_CACHE)) {
    const cached = readFileSync(FAMILY_PRICE_CACHE, "utf8").trim();
    if (isValidStripePriceId(cached)) {
      return cached;
    }
  }

  const product = await stripe.products.create({
    name: "E2E Captain Family",
    tax_code: "txcd_10103000",
    metadata: { e2e: "billing-trial" },
  });
  const price = await stripe.prices.create({
    product: product.id,
    currency: "eur",
    unit_amount: 1799,
    // §19 UStG, test mode only. unspecified adds no tax and stays changeable.
    tax_behavior: "unspecified",
    recurring: { interval: "month" },
    metadata: { e2e: "billing-trial", plan: "saas_family" },
  });

  mkdirSync(ARTIFACTS_DIR, { recursive: true });
  writeFileSync(FAMILY_PRICE_CACHE, `${price.id}\n`, "utf8");
  console.log(`Created Stripe E2E Family price: ${price.id}`);
  return price.id;
}

function writeStripeE2eEnv(values: Record<string, string>): void {
  mkdirSync(ARTIFACTS_DIR, { recursive: true });
  const lines = Object.entries(values).map(([key, value]) => `${key}=${value}`);
  writeFileSync(STRIPE_E2E_ENV, `${lines.join("\n")}\n`, "utf8");
}

async function main(): Promise<void> {
  if (existsSync(ENV_LOCAL)) {
    loadEnv({ path: ENV_LOCAL, quiet: true });
  }

  const secretKey = readEnvLocalValue("STRIPE_SECRET_KEY");
  const webhookSecret = readEnvLocalValue("STRIPE_WEBHOOK_SECRET");
  if (!secretKey || !webhookSecret) {
    console.log(
      "Stripe E2E env: skipped (set STRIPE_SECRET_KEY + STRIPE_WEBHOOK_SECRET in .env.local)",
    );
    // Exit explicitly. A live handle from an imported SDK would otherwise
    // keep tsx running, and Playwright would never start.
    process.exit(0);
  }

  const stripe = new Stripe(secretKey, {
    apiVersion: "2026-08-26.dahlia",
    typescript: true,
  });

  const familyPriceId = await ensureFamilyPriceId(
    stripe,
    readEnvLocalValue("STRIPE_PRICE_SAAS_FAMILY"),
  );

  const trialDays = readEnvLocalValue("STRIPE_SAAS_TRIAL_DAYS") ?? "34";
  const values: Record<string, string> = {
    STRIPE_SECRET_KEY: secretKey,
    STRIPE_WEBHOOK_SECRET: webhookSecret,
    STRIPE_PRICE_SAAS_FAMILY: familyPriceId,
    STRIPE_SUBSCRIPTIONS_ENABLED: "true",
    STRIPE_SAAS_TRIAL_DAYS: trialDays,
  };

  // Checkout fails closed until a mode is named. E2E still keeps the test
  // key on STRIPE_SECRET_KEY. Sandbox reads STRIPE_TEST_*, and the trial
  // webhook is livemode false, so an unset mode with sk_test_ is sandbox.
  const explicitMode = readEnvLocalValue("STRIPE_ACCOUNT_MODE");
  const mode =
    explicitMode === "live" || explicitMode === "sandbox"
      ? explicitMode
      : secretKey.startsWith("sk_test_")
        ? "sandbox"
        : secretKey.startsWith("sk_live_")
          ? "live"
          : null;
  if (mode) values.STRIPE_ACCOUNT_MODE = mode;
  if (mode === "sandbox") {
    const first = (...keys: string[]) => {
      for (const key of keys) {
        const value = readEnvLocalValue(key);
        if (value) return value;
      }
      return null;
    };
    values.STRIPE_TEST_SECRET_KEY =
      first("STRIPE_TEST_SECRET_KEY") ?? secretKey;
    values.STRIPE_TEST_WEBHOOK_SECRET =
      first("STRIPE_TEST_WEBHOOK_SECRET") ?? webhookSecret;
    values.STRIPE_TEST_PRICE_SAAS_FAMILY =
      first("STRIPE_TEST_PRICE_SAAS_FAMILY") ?? familyPriceId;
    const proPrice = first(
      "STRIPE_TEST_PRICE_SAAS_PRO",
      "STRIPE_PRICE_SAAS_PRO",
    );
    if (proPrice) values.STRIPE_TEST_PRICE_SAAS_PRO = proPrice;
    const publishable = first(
      "NEXT_PUBLIC_STRIPE_TEST_PUBLISHABLE_KEY",
      "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
    );
    if (publishable?.startsWith("pk_test_")) {
      values.NEXT_PUBLIC_STRIPE_TEST_PUBLISHABLE_KEY = publishable;
    }
  }

  writeStripeE2eEnv(values);

  console.log(`Stripe E2E env ready → ${STRIPE_E2E_ENV}`);
  process.exit(0);
}

main().catch((error) => {
  console.error(
    "Stripe E2E env setup failed:",
    error instanceof Error ? error.message : String(error),
  );
  process.exit(1);
});
