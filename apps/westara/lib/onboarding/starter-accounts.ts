import "server-only";

import { eq } from "drizzle-orm";
import { ensureAccountShellsByType } from "@/lib/captain/accounts";
import { withUserDb } from "@/lib/db";
import { accounts } from "@/lib/db/domain-schema";
import {
  buildOnboardingSeedPlan,
  type OnboardingSeedPlan,
  type OnboardingSeedPlanInput,
} from "@/lib/onboarding/onboarding-seed-plan-shared";
import {
  normalizeStarterCurrency,
  normalizeStarterLocale,
  type StarterAccountSeedId,
  starterAccountsToCreate,
} from "@/lib/onboarding/starter-accounts-shared";
import { getPlatformOnboardingSettings } from "@/lib/ops/platform-onboarding-settings";

export type EnsureStarterAccountsOptions = {
  /** Profile base currency — defaults to EUR. */
  nativeCurrency?: string;
  /** UI locale for shell names (en|de). */
  locale?: string | null;
  /**
   * Catalog slots to consider. Empty = create nothing.
   * Omit only in tests that want the full catalog.
   */
  seedIds?: readonly StarterAccountSeedId[];
};

/**
 * Load Ops starter-shell policy and resolve a pure seed plan.
 * Missing / unreadable settings fail closed to off (no shells).
 */
export async function buildOnboardingSeedPlanForUser(
  input: Omit<OnboardingSeedPlanInput, "starterShells" | "matchFocus">,
): Promise<OnboardingSeedPlan> {
  const settings = await getPlatformOnboardingSettings();
  return buildOnboardingSeedPlan({
    ...input,
    starterShells: settings.starterShells,
    matchFocus: settings.matchFocus,
  });
}

/**
 * Idempotent empty role shells so import, logbook, and cash linking never
 * require creating an account first. Which slots run is the caller's plan.
 *
 * Pre-filters with pure seed alias matching (locale + suffix + legacy), then
 * inserts missing names in one tenant transaction.
 */
export async function ensureStarterAccounts(
  userId: string,
  options?: EnsureStarterAccountsOptions,
): Promise<number> {
  const seedIds = options?.seedIds;
  if (seedIds && seedIds.length === 0) return 0;

  const nativeCurrency = normalizeStarterCurrency(options?.nativeCurrency);
  const locale = normalizeStarterLocale(options?.locale);

  const existing = await withUserDb(userId, async (db) =>
    db
      .select({ name: accounts.name, accountType: accounts.accountType })
      .from(accounts)
      .where(eq(accounts.userId, userId)),
  );

  const defs = starterAccountsToCreate(
    existing.map((row) => ({
      name: String(row.name),
      accountType: String(row.accountType),
    })),
    locale,
    seedIds,
  );

  return ensureAccountShellsByType(
    userId,
    defs.map((def) => ({
      name: def.name,
      accountType: def.accountType,
      nativeCurrency,
      network: def.network,
      color: def.color,
    })),
  );
}

/**
 * Apply structural account shells from a pure onboarding plan.
 * Empty `starterSeedIds` is a no-op (Ops preset off).
 */
export async function applyOnboardingSeedPlan(
  userId: string,
  plan: OnboardingSeedPlan,
): Promise<void> {
  if (plan.starterSeedIds.length === 0) return;
  await ensureStarterAccounts(userId, {
    nativeCurrency: plan.nativeCurrency,
    locale: plan.locale,
    seedIds: plan.starterSeedIds,
  });
}
