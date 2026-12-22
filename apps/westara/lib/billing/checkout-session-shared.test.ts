import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type Stripe from "stripe";
import { describe, expect, it } from "vitest";

import {
  CHECKOUT_ADAPTIVE_PRICING_DISABLED,
  CHECKOUT_MANAGED_PAYMENTS_DISABLED,
  withCheckoutSessionDefaults,
} from "@/lib/billing/checkout-session-shared";

const appRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const repoRoot = path.resolve(appRoot, "../..");
const SKIP_DIRS = new Set(["node_modules", "dist", "coverage", "build"]);

function listSourceFiles(dir: string): string[] {
  const out: string[] = [];
  // Dirent types do not follow symlinks (repo has dangling/looping links).
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const name = entry.name;
    if (SKIP_DIRS.has(name) || name.startsWith(".")) continue;
    const full = path.join(dir, name);
    if (entry.isDirectory()) {
      out.push(...listSourceFiles(full));
    } else if (
      entry.isFile() &&
      /\.(ts|tsx|mts|cts|js|mjs|cjs)$/.test(name) &&
      !/\.test\.tsx?$/.test(name)
    ) {
      out.push(full);
    }
  }
  return out;
}

describe("withCheckoutSessionDefaults", () => {
  it("disables Stripe Managed Payments and keeps custom_text", () => {
    const params: Stripe.Checkout.SessionCreateParams = {
      mode: "subscription",
      line_items: [{ price: "price_123", quantity: 1 }],
      custom_text: { submit: { message: "Legal notice" } },
    };
    const result = withCheckoutSessionDefaults(params);
    expect(result.managed_payments).toEqual({ enabled: false });
    expect(result.adaptive_pricing).toEqual({ enabled: false });
    expect(result.custom_text).toEqual({
      submit: { message: "Legal notice" },
    });
    expect(result.mode).toBe("subscription");
    // Input is not mutated.
    expect(params.managed_payments).toBeUndefined();
    expect(params.adaptive_pricing).toBeUndefined();
  });

  it("overrides caller-supplied managed_payments and adaptive_pricing", () => {
    const result = withCheckoutSessionDefaults({
      mode: "payment",
      managed_payments: { enabled: true },
      adaptive_pricing: { enabled: true },
    });
    expect(result.managed_payments).toEqual({ enabled: false });
    expect(result.adaptive_pricing).toEqual({ enabled: false });
    expect(CHECKOUT_MANAGED_PAYMENTS_DISABLED).toEqual({ enabled: false });
    expect(CHECKOUT_ADAPTIVE_PRICING_DISABLED).toEqual({ enabled: false });
  });
});

describe("checkout.sessions.create call sites", () => {
  // Scans the whole monorepo (apps, packages, scripts): every create call must go
  // through the wrapper, which disables Managed Payments and Adaptive Pricing.
  it("wrap params with withCheckoutSessionDefaults (repo-wide)", () => {
    const files = listSourceFiles(repoRoot);
    const callSites: string[] = [];
    const unwrapped: string[] = [];
    for (const file of files) {
      const src = readFileSync(file, "utf8");
      const re =
        /checkout\s*\.\s*sessions\s*\.\s*create\(\s*([A-Za-z_$][\w$]*)?/g;
      for (const match of src.matchAll(re)) {
        const rel = path.relative(appRoot, file);
        callSites.push(rel);
        if (match[1] !== "withCheckoutSessionDefaults") unwrapped.push(rel);
      }
    }
    // Subscriptions + donations today; guard against silently losing them.
    expect(callSites).toEqual(
      expect.arrayContaining([
        path.join("lib", "billing", "subscriptions.ts"),
        path.join("lib", "billing", "donations.ts"),
      ]),
    );
    expect(unwrapped).toEqual([]);
  });
});
