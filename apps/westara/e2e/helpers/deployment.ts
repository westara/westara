import { existsSync } from "node:fs";
import { resolve } from "node:path";

import type { APIRequestContext } from "@playwright/test";
import { config as loadEnv } from "dotenv";
import { and, eq } from "drizzle-orm";

import { hashPassword } from "@/lib/auth/password";
import {
  buildSaasHouseholdBillingInsert,
  isSignupTrialActive,
  SIGNUP_TRIAL_DEFAULT_DAYS,
} from "@/lib/billing/signup-trial-shared";
import { withOwnerDb } from "@/lib/db";
import { profiles, userSettings, users } from "@/lib/db/auth-schema";
import { billingDonationEvents } from "@/lib/db/billing-schema";
import {
  auditLog,
  emailConsent,
  householdMembers,
} from "@/lib/db/domain-schema";
import { applyE2eDatabaseEnv } from "@/lib/db/e2e-database-guard-shared";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { households } from "@/lib/db/schema";
import { staffRoles } from "@/lib/db/staff-schema";
import type { DeploymentMode } from "@/lib/deployment/mode-shared";

// Prefer monorepo root env, then app-local, then isolated E2E DB overrides.
const repoRoot = resolve(process.cwd(), "../..");
for (const envPath of [
  resolve(process.cwd(), ".env.local"),
  resolve(repoRoot, ".env.local"),
]) {
  if (existsSync(envPath)) {
    loadEnv({ path: envPath, quiet: true });
    break;
  }
}
const e2eEnvPath = resolve(repoRoot, ".env.e2e.local");
if (existsSync(e2eEnvPath)) {
  loadEnv({ path: e2eEnvPath, override: true, quiet: true });
}
// Remap E2E_DATABASE_URL → DATABASE_URL* when helpers hit the DB directly.
applyE2eDatabaseEnv(process.env);

export const E2E_DEPLOYMENT_PASSWORD = "E2e-Deploy-Test-12";

/** Outside the 14-day “recent onboarding” window — shared E2E captain is established. */
const E2E_CAPTAIN_ONBOARDING_COMPLETED_AT = new Date(
  "2020-06-01T12:00:00.000Z",
);

/**
 * Create auth user + profile shell via owner DB.
 * Does **not** import `@/lib/auth/credentials` — that module pulls
 * `ensure-captain-profile` (`server-only`), which throws in the Playwright process.
 */
async function registerCaptainAccountForE2e(input: {
  email: string;
  password: string;
  displayName: string;
}): Promise<"created" | "exists"> {
  const normalized = input.email.trim().toLowerCase();
  const displayName = input.displayName.trim() || "E2E Captain";
  const passwordHash = await hashPassword(input.password);

  return withOwnerDb(async (db) => {
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalized))
      .limit(1);
    if (existing) return "exists" as const;

    const [created] = await db
      .insert(users)
      .values({
        email: normalized,
        name: displayName,
        emailVerified: new Date(),
        passwordHash,
      })
      .returning({ id: users.id });

    await db
      .insert(profiles)
      .values({
        id: created.id,
        displayName,
      })
      .onConflictDoNothing();

    await db
      .insert(userSettings)
      .values({ userId: created.id })
      .onConflictDoNothing();

    return "created" as const;
  });
}

/** Idempotent DB provision — avoids HTTP register rate limits during global-auth setup. */
export async function provisionE2eCaptainAccount(
  email: string,
  password: string,
): Promise<void> {
  await registerCaptainAccountForE2e({
    email,
    password,
    displayName: "E2E Captain",
  });
  await syncE2eCaptainAuthState(email, password);
}

const E2E_RADAR_STAFF_ROLE = "support" as const;
const E2E_RADAR_STAFF_NOTE = "e2e radar staff preview";

/**
 * Grant ops staff to an E2E captain so Radar staff-preview UI/APIs work.
 * Default E2E captain stays non-staff (nav hides Beobachtung / Radar).
 * Always pair with `revokeE2eCaptainRadarStaff` in afterAll / finally so
 * other suites (DE nav, critical flow) still see Radar hidden.
 *
 * After grant/revoke, the next navigation must be a **full** page load
 * (`page.goto` / `gotoCaptain`) so the captain layout re-resolves
 * `CaptainRadarAccessProvider` — soft client nav alone can leave stale chrome.
 */
export async function grantE2eCaptainRadarStaff(email: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  await withOwnerDb(async (db) => {
    const [user] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalized))
      .limit(1);
    if (!user) {
      throw new Error(`grantE2eCaptainRadarStaff: no user for ${normalized}`);
    }
    await db
      .insert(staffRoles)
      .values({
        userId: user.id,
        role: E2E_RADAR_STAFF_ROLE,
        note: E2E_RADAR_STAFF_NOTE,
        revokedAt: null,
      })
      .onConflictDoUpdate({
        target: [staffRoles.userId, staffRoles.role],
        set: {
          revokedAt: null,
          note: E2E_RADAR_STAFF_NOTE,
          grantedAt: new Date(),
        },
      });
  });
}

/**
 * Soft-revoke only the E2E Radar staff grant (idempotent).
 * Scoped to role + note so we never wipe unrelated staff_roles rows.
 */
export async function revokeE2eCaptainRadarStaff(email: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  await withOwnerDb(async (db) => {
    const [user] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalized))
      .limit(1);
    if (!user) return;
    await db
      .update(staffRoles)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(staffRoles.userId, user.id),
          eq(staffRoles.role, E2E_RADAR_STAFF_ROLE),
          eq(staffRoles.note, E2E_RADAR_STAFF_NOTE),
        ),
      );
  });
}

/**
 * Solo signup-trial length for the shared captain.
 * A non-positive env value is the product kill switch for *new* households.
 * The shared captain still needs an active trial so Ask and reports stay unlocked.
 */
function e2eSignupTrialDays(): number {
  const trialRaw = process.env.STRIPE_SAAS_TRIAL_DAYS?.trim();
  const parsed = trialRaw
    ? Number.parseInt(trialRaw, 10)
    : SIGNUP_TRIAL_DEFAULT_DAYS;
  return Number.isFinite(parsed) && parsed > 0
    ? parsed
    : SIGNUP_TRIAL_DEFAULT_DAYS;
}

/**
 * Shared captain stays on the Solo signup trial (Ask, reports, Contracts).
 * Skips a live Stripe subscription. No-op before the household exists, so
 * ephemeral checkout users can still reset to Free after onboarding.
 */
export async function ensureE2eCaptainSignupTrial(
  email: string,
): Promise<void> {
  const normalized = email.trim().toLowerCase();
  const trialDays = e2eSignupTrialDays();

  await withOwnerDb(async (db) => {
    const [user] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalized))
      .limit(1);
    if (!user) return;

    const memberships = await db
      .select({
        householdId: householdMembers.householdId,
        role: householdMembers.role,
      })
      .from(householdMembers)
      .where(eq(householdMembers.userId, user.id));
    const owned =
      memberships.find((membership) => membership.role === "owner") ??
      memberships[0];
    if (!owned) return;

    const [billing] = await db
      .select({
        billingMode: householdBilling.billingMode,
        subscriptionStatus: householdBilling.subscriptionStatus,
        stripeSubscriptionId: householdBilling.stripeSubscriptionId,
        compedUntil: householdBilling.compedUntil,
      })
      .from(householdBilling)
      .where(eq(householdBilling.householdId, owned.householdId))
      .limit(1);

    const liveStripe =
      Boolean(billing?.stripeSubscriptionId) &&
      (billing?.subscriptionStatus === "active" ||
        billing?.subscriptionStatus === "trialing");
    if (liveStripe) return;
    if (
      isSignupTrialActive({
        billingMode: billing?.billingMode,
        until: billing?.compedUntil,
      })
    ) {
      return;
    }

    const next = buildSaasHouseholdBillingInsert({ trialDays });
    const patch = {
      planId: next.planId,
      billingMode: next.billingMode,
      subscriptionStatus: next.subscriptionStatus,
      compedUntil: next.compedUntil,
      compedNote: next.compedNote,
      signupTrialUsedAt: next.signupTrialUsedAt,
      updatedAt: new Date(),
    };
    if (billing) {
      await db
        .update(householdBilling)
        .set(patch)
        .where(eq(householdBilling.householdId, owned.householdId));
      return;
    }
    await db.insert(householdBilling).values({
      householdId: owned.householdId,
      ...patch,
    });
  });
}

/** Align shared E2E captain with SaaS auth gates (verified email, onboarding done, password). */
export async function syncE2eCaptainAuthState(
  email: string,
  password: string,
): Promise<void> {
  const normalized = email.trim().toLowerCase();
  const passwordHash = await hashPassword(password);
  await withOwnerDb(async (db) => {
    await db
      .update(users)
      .set({
        passwordHash,
        emailVerified: new Date(),
      })
      .where(eq(users.email, normalized));

    const [user] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalized))
      .limit(1);
    if (!user) return;

    await db
      .update(profiles)
      .set({
        onboardingCompletedAt: E2E_CAPTAIN_ONBOARDING_COMPLETED_AT,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, user.id));

    await db
      .insert(userSettings)
      .values({ userId: user.id, locale: "en", updatedAt: new Date() })
      .onConflictDoUpdate({
        target: userSettings.userId,
        set: { locale: "en", updatedAt: new Date() },
      });
  });
  await ensureE2eCaptainSignupTrial(normalized);
}

export type SetupStatusResponse = {
  ok: boolean;
  mode: DeploymentMode;
  needsSetup: boolean;
  registrationEnabled: boolean;
};

export type DeploymentRuntimePayload = {
  mode: DeploymentMode;
  registrationEnabled: boolean;
  googleLoginEnabled: boolean;
  appleLoginEnabled: boolean;
};

export async function fetchSetupStatus(
  request: APIRequestContext,
): Promise<SetupStatusResponse> {
  const res = await request.get("/api/setup/status");
  if (!res.ok()) {
    throw new Error(`setup/status failed: ${res.status()}`);
  }
  return (await res.json()) as SetupStatusResponse;
}

export async function fetchDeploymentRuntime(
  request: APIRequestContext,
): Promise<DeploymentRuntimePayload> {
  const res = await request.get("/api/deployment/runtime");
  if (!res.ok()) {
    throw new Error(`deployment/runtime failed: ${res.status()}`);
  }
  const body = (await res.json()) as { runtime: DeploymentRuntimePayload };
  return body.runtime;
}

/** Credentials sign-in for ephemeral E2E users — sets session on the page context. */
export async function signInCaptainForE2e(
  page: import("@playwright/test").Page,
  email: string,
  password: string,
  callbackUrl = "/bridge",
): Promise<void> {
  const csrfRes = await page.request.get("/api/auth/csrf");
  if (!csrfRes.ok()) {
    throw new Error(`auth/csrf failed: ${csrfRes.status()}`);
  }
  const { csrfToken } = (await csrfRes.json()) as { csrfToken: string };

  const signInRes = await page.request.post("/api/auth/callback/credentials", {
    form: {
      csrfToken,
      email,
      password,
      callbackUrl,
      json: "true",
    },
  });
  const body = (await signInRes.json()) as { url?: string; error?: string };
  if (!signInRes.ok()) {
    throw new Error(
      `credentials sign-in failed: ${signInRes.status()}${body.error ? ` (${body.error})` : ""}`,
    );
  }
  if (body.error) {
    throw new Error(`credentials sign-in error: ${body.error}`);
  }
}

/** Ephemeral user sign-in — sync password hash then credentials API with retries. */
export async function signInEphemeralCaptainForE2e(
  page: import("@playwright/test").Page,
  email: string,
  password: string,
  callbackUrl = "/bridge",
): Promise<void> {
  const { expect } = await import("@playwright/test");
  await expect(async () => {
    await syncE2eCaptainAuthState(email, password);
    await signInCaptainForE2e(page, email, password, callbackUrl);
  }).toPass({ timeout: 45_000 });
}

/** UI credentials sign-in — matches saas-onboarding flow (CSRF + cookie session). */
export async function signInCaptainViaUiForE2e(
  page: import("@playwright/test").Page,
  email: string,
  password: string,
  waitForPath: string | RegExp = /\/(onboarding|bridge)/,
): Promise<void> {
  const { expect } = await import("@playwright/test");
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  const signInEmail = page.locator("#signin-email");
  const signInPassword = page.locator("#signin-password");
  await page
    .locator('#signin-email, [data-testid="login-use-password"]')
    .first()
    .waitFor({ state: "visible", timeout: 10_000 });
  if (!(await signInEmail.isVisible())) {
    await page.getByTestId("login-use-password").click();
  }
  await signInEmail.waitFor({ state: "visible", timeout: 10_000 });
  await signInEmail.click();
  await signInEmail.fill(email);
  await expect(signInEmail).toHaveValue(email, { timeout: 5_000 });
  await signInPassword.click();
  await signInPassword.fill(password);
  await expect(signInPassword).toHaveValue(password, { timeout: 5_000 });
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL(waitForPath, { timeout: 30_000 });
}

/** Idempotent captain for onboarding E2E — verified email, onboarding gate open. */
export async function provisionOnboardingCaptainForE2e(
  email: string,
  password: string,
  displayName: string,
): Promise<void> {
  const normalized = email.trim().toLowerCase();
  await deleteUserByEmailForE2e(normalized);
  await registerCaptainAccountForE2e({
    email: normalized,
    password,
    displayName,
  });

  const passwordHash = await hashPassword(password);
  await withOwnerDb(async (db) => {
    await db
      .update(users)
      .set({
        passwordHash,
        emailVerified: new Date(),
      })
      .where(eq(users.email, normalized));

    const [user] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalized))
      .limit(1);
    if (!user) {
      throw new Error(
        `provisionOnboardingCaptainForE2e: user missing (${normalized})`,
      );
    }

    await db
      .update(profiles)
      .set({ onboardingCompletedAt: null, updatedAt: new Date() })
      .where(eq(profiles.id, user.id));

    await db
      .insert(userSettings)
      .values({ userId: user.id, locale: "en", updatedAt: new Date() })
      .onConflictDoUpdate({
        target: userSettings.userId,
        set: { locale: "en", updatedAt: new Date() },
      });
  });
}

/** E2E helper — bypasses Resend; not a production code path. */
export async function markEmailVerifiedForE2e(email: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  await withOwnerDb(async (db) => {
    await db
      .update(users)
      .set({ emailVerified: new Date() })
      .where(eq(users.email, normalized));
  });
}

/** Skips SaaS onboarding gate for the shared E2E captain. */
export async function markOnboardingCompleteForE2e(
  email: string,
): Promise<void> {
  const normalized = email.trim().toLowerCase();
  await withOwnerDb(async (db) => {
    const [user] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalized))
      .limit(1);
    if (!user) return;
    await db
      .update(profiles)
      .set({ onboardingCompletedAt: new Date(), updatedAt: new Date() })
      .where(eq(profiles.id, user.id));
  });
}

/** Removes an ephemeral deployment-flow user created during E2E. */
export async function deleteUserByEmailForE2e(email: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  await withOwnerDb(async (db) => {
    const [row] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalized))
      .limit(1);
    if (!row) return;

    // Purge billing rows for owned households (archive:false for E2E ephemeral users).
    // Inline to avoid importing server-only module from E2E test process.
    const ownedHouseholds = await db
      .select({ id: households.id })
      .from(households)
      .where(eq(households.ownerId, row.id));
    for (const household of ownedHouseholds) {
      await db
        .delete(billingDonationEvents)
        .where(eq(billingDonationEvents.householdId, household.id));
      await db
        .delete(householdBilling)
        .where(eq(householdBilling.householdId, household.id));
      await db.delete(households).where(eq(households.id, household.id));
    }

    await db.delete(emailConsent).where(eq(emailConsent.userId, row.id));
    await db.delete(auditLog).where(eq(auditLog.userId, row.id));
    await db.delete(users).where(eq(users.id, row.id));
  });
}
