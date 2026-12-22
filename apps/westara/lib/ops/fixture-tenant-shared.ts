/**
 * Identify Playwright / Vitest fixture tenants that should not inflate Ops
 * "real household" counts. Client-safe pure helpers.
 *
 * Safe defaults: only @example.com addresses with e2e-/vitest-/rls-/debug-/ui- prefixes.
 * Shared E2E captain (`captain@example.com`) is fixture but kept unless
 * explicitly included — local Playwright may still rely on it.
 */

export const SHARED_E2E_CAPTAIN_EMAIL = "captain@example.com";

/**
 * Disposable fixture emails: e2e-/vitest-/rls-/debug-/ui-* @example.com.
 * `ui-*` covers local agent/browser verification (never a real captain).
 * Source of truth for JS checks and Ops SQL browse filter (same pattern, case-insensitive).
 * Does **not** match `captain@example.com` (shared E2E captain).
 */
export const FIXTURE_TENANT_EMAIL_PATTERN =
  "^(e2e[-_]|vitest[-_]|rls[-_]|debug[-_]|ui[-_])[^@]*@example\\.com$";

/**
 * Stable demo logins (`demo-…@example.com`). Not disposable fixtures.
 * `clear-fixture-tenants` skips them unless `--include-demo` is set.
 */
export const DEMO_TENANT_EMAIL_PATTERN = "^demo[-_][^@]*@example\\.com$";

const FIXTURE_TENANT_EMAIL_RE = new RegExp(FIXTURE_TENANT_EMAIL_PATTERN, "i");
const DEMO_TENANT_EMAIL_RE = new RegExp(DEMO_TENANT_EMAIL_PATTERN, "i");

/**
 * True when an email is a disposable test registration (E2E/Vitest),
 * not a real early-access captain.
 */
export function isFixtureTenantEmail(
  email: string | null | undefined,
  options?: { includeSharedE2eCaptain?: boolean },
): boolean {
  const normalized = email?.trim().toLowerCase() ?? "";
  if (!normalized) return false;

  if (normalized === SHARED_E2E_CAPTAIN_EMAIL) {
    return options?.includeSharedE2eCaptain === true;
  }

  return FIXTURE_TENANT_EMAIL_RE.test(normalized);
}

/** True for `demo-…@example.com` / `demo_…@example.com` only. */
export function isDemoTenantEmail(email: string | null | undefined): boolean {
  const normalized = email?.trim().toLowerCase() ?? "";
  if (!normalized) return false;
  return DEMO_TENANT_EMAIL_RE.test(normalized);
}

/**
 * Real Ops metrics skip disposable fixtures and demo tenants.
 * Pass `includeSharedE2eCaptain` when the shared Playwright captain
 * must also stay out of the count.
 */
export function isExcludedFromRealMetrics(
  email: string | null | undefined,
  options?: { includeSharedE2eCaptain?: boolean },
): boolean {
  return isDemoTenantEmail(email) || isFixtureTenantEmail(email, options);
}

export function partitionHouseholdCounts(input: {
  total: number;
  fixture: number;
}): { total: number; fixture: number; real: number } {
  const fixture = Math.max(0, Math.min(input.fixture, input.total));
  return {
    total: input.total,
    fixture,
    real: Math.max(0, input.total - fixture),
  };
}
