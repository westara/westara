/**
 * Seed the typed demo dataset.
 *
 * Dry-run by default. Does not connect when the database URL is unset.
 * `--execute` writes only on localhost or the exact Neon e2e host.
 * Production is refused. There is no override.
 * Set DATABASE_SERVICE_URL, DATABASE_URL_UNPOOLED, and DATABASE_URL to the
 * same target. One prod-like value refuses the run. `--stripe-test` is refused
 * when any resolved URL is production.
 *
 *   pnpm db:seed:demo
 *   pnpm db:seed:demo -- --execute
 *   pnpm db:seed:demo -- --execute --stripe-test
 *
 * Secrets: DEMO_SEED_PASSWORD, DEMO_SEED_TOTP_SECRET, INTEGRATION_SECRETS_KEY.
 * Stripe test mode reads STRIPE_SECRET_KEY (must start with sk_test_),
 * STRIPE_PRICE_SAAS_PRO, and STRIPE_PRICE_SAAS_FAMILY. No live key, no fallback.
 */
import { config } from "dotenv";
import Stripe from "stripe";

import { buildDemoDataset } from "../apps/westara/fixtures/demo/build-dataset";
import { sumDemoCredits } from "../apps/westara/fixtures/demo/credits";
import { DEMO_SCENARIO_IDS } from "../apps/westara/fixtures/demo/types";
import {
  hashPassword,
  isPasswordStrongEnough,
} from "../apps/westara/lib/auth/password";
import { encryptIntegrationSecret } from "../apps/westara/lib/crypto/integration-secrets-core";
import {
  assertDemoStripeAllowed,
  resolveDemoSeedTarget,
} from "../apps/westara/lib/demo/demo-seed-guard-shared";
import { writeDemoDataset } from "../apps/westara/lib/demo/write-demo-dataset";
import { resolveEnvLocal } from "./repo-paths.mts";

const envLocal = resolveEnvLocal();
if (envLocal) config({ path: envLocal });

const execute = process.argv.includes("--execute");
const stripeTest = process.argv.includes("--stripe-test");

const dataset = buildDemoDataset();
const target = resolveDemoSeedTarget(process.env);
const url = target.ok ? target.url : "";

console.log(
  `Demo dataset v${dataset.version} · ${dataset.households.length} households · ${dataset.users.length} users · ${DEMO_SCENARIO_IDS.length} scenarios`,
);
console.log(
  `KI current: empty ${sumDemoCredits(dataset, "empty-free", "current")} · solo ${sumDemoCredits(dataset, "solo-paid", "current")} · family ${sumDemoCredits(dataset, "family", "current")} · edge ${sumDemoCredits(dataset, "edge-ai-off", "current")} (previous ${sumDemoCredits(dataset, "edge-ai-off", "previous")})`,
);
for (const user of dataset.users) {
  console.log(
    `  ${user.email} · ${user.locale} · ${user.role} · 2FA ${user.totp}`,
  );
}

let hostMode: "local" | "e2e" | "production" | null = null;
if (!target.ok) {
  const anyUrl = [
    process.env.DATABASE_SERVICE_URL,
    process.env.DATABASE_URL_UNPOOLED,
    process.env.DATABASE_URL,
  ].some((value) => (value?.trim() ?? "").length > 0);
  if (anyUrl || execute) {
    console.error(target.message);
    process.exit(1);
  }
  console.log("No database URL. Dry-run did not connect.");
} else {
  hostMode = target.mode;
  console.log(`Database host accepted (${target.mode}).`);
}

if (!execute) {
  if (stripeTest) {
    console.error("--stripe-test only runs with --execute.");
    process.exit(1);
  }
  console.log(
    "Dry-run only. Re-run with --execute to replace demo-…@example.com.",
  );
  process.exit(0);
}

const password = process.env.DEMO_SEED_PASSWORD ?? "";
for (const user of dataset.users) {
  if (!isPasswordStrongEnough(password, { email: user.email })) {
    console.error(
      "DEMO_SEED_PASSWORD is missing or does not pass the product password policy.",
    );
    process.exit(1);
  }
}

let totpSecretEnc: string | null = null;
if (dataset.users.some((user) => user.totp !== "off")) {
  const totp = process.env.DEMO_SEED_TOTP_SECRET?.trim() ?? "";
  if (!totp) {
    console.error(
      "DEMO_SEED_TOTP_SECRET is required when a demo user has 2FA.",
    );
    process.exit(1);
  }
  totpSecretEnc = encryptIntegrationSecret(totp);
  if (!totpSecretEnc?.startsWith("enc:v1:")) {
    console.error(
      "INTEGRATION_SECRETS_KEY must be set so the TOTP secret is encrypted.",
    );
    process.exit(1);
  }
}

if (stripeTest) {
  const secret = process.env.STRIPE_SECRET_KEY ?? "";
  if (!hostMode) {
    console.error("Stripe test mode needs a database host.");
    process.exit(1);
  }
  try {
    assertDemoStripeAllowed({
      mode: hostMode,
      stripeTest: true,
      secret,
    });
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
  const proPrice = process.env.STRIPE_PRICE_SAAS_PRO?.trim() ?? "";
  const familyPrice = process.env.STRIPE_PRICE_SAAS_FAMILY?.trim() ?? "";
  if (!proPrice || !familyPrice) {
    console.error(
      "STRIPE_PRICE_SAAS_PRO and STRIPE_PRICE_SAAS_FAMILY are required. No fallback.",
    );
    process.exit(1);
  }
  const stripe = new Stripe(secret, { apiVersion: "2026-08-26.dahlia" });
  for (const household of dataset.households) {
    if (!household.stripeSubscriptionId) continue;
    const price = household.planId === "saas_family" ? familyPrice : proPrice;
    const customer = await stripe.customers.create({
      email: household.ownerEmail,
      name: household.name,
      metadata: { demo: "1", household: household.id },
    });
    const subscription = await stripe.subscriptions.create({
      customer: customer.id,
      items: [{ price }],
      automatic_tax: { enabled: false },
    });
    household.stripeCustomerId = customer.id;
    household.stripeSubscriptionId = subscription.id;
    console.log(`Stripe test subscription created for ${household.id}.`);
  }
}

const written = await writeDemoDataset(dataset, {
  url,
  passwordHash: await hashPassword(password),
  totpSecretEnc,
});
console.log(`Seeded ${written.users} demo user(s).`);
process.exit(0);
