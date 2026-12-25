import "server-only";

import { eq } from "drizzle-orm";

import { PLACEHOLDER_DISPLAY_NAME } from "@/lib/captain/profile/placeholder-name-shared";
import { type CaptainDb, withServiceDb, withUserDb } from "@/lib/db";
import { profiles, userSettings, users } from "@/lib/db/auth-schema";
import { formatDbErrorForLog } from "@/lib/db/postgres-error-shared";
import { logger } from "@/lib/logger";

/** Coalesce concurrent ensures for the same user within one isolate. */
const ensureInflight = new Map<string, Promise<void>>();
/** Short positive TTL cache so hot reads don't repeat 3 owner-DB queries on every load. */
const ENSURED_PROFILE_TTL_MS = 5 * 60_000;
const ENSURED_PROFILE_MAX_ENTRIES = 2_000;
const ensuredProfileAt = new Map<string, number>();

function isProfileEnsureCacheActive(): boolean {
  return process.env.NODE_ENV !== "test" && process.env.VITEST !== "true";
}

function isProfileRecentlyEnsured(userId: string): boolean {
  if (!isProfileEnsureCacheActive()) return false;
  const ts = ensuredProfileAt.get(userId);
  if (ts === undefined) return false;
  if (Date.now() - ts < ENSURED_PROFILE_TTL_MS) return true;
  ensuredProfileAt.delete(userId);
  return false;
}

function markProfileEnsured(userId: string): void {
  if (!isProfileEnsureCacheActive()) return;
  if (ensuredProfileAt.size >= ENSURED_PROFILE_MAX_ENTRIES) {
    const oldest = ensuredProfileAt.keys().next().value;
    if (oldest !== undefined) ensuredProfileAt.delete(oldest);
  }
  ensuredProfileAt.set(userId, Date.now());
}

export function invalidateEnsuredProfileShellCache(userId: string): void {
  ensuredProfileAt.delete(userId);
}

/** Thrown when shell bootstrap cannot run because the auth user row is gone. */
export class CaptainAccountGoneError extends Error {
  readonly code = "ACCOUNT_GONE" as const;

  constructor(userId: string) {
    super(`Captain account no longer exists: ${userId}`);
    this.name = "CaptainAccountGoneError";
  }
}

/**
 * Ensure `profiles` + empty `user_settings` exist for a user.
 *
 * Must use the service/owner connection: under FORCE RLS, `captain_app` often
 * cannot see the new `users` row when validating `profiles.id → users.id`, so
 * tenant-scoped inserts fail or leave a user without a profile shell.
 *
 * @throws {CaptainAccountGoneError} when the users row is missing (tenant wipe).
 */
export async function ensureCaptainProfileShell(
  userId: string,
  options?: { displayName?: string; force?: boolean },
): Promise<void> {
  if (!options?.force && isProfileRecentlyEnsured(userId)) {
    return;
  }
  const displayName = options?.displayName?.trim() ?? "";
  const existing = ensureInflight.get(userId);
  if (existing) {
    await existing;
    return;
  }

  const work = withServiceDb(async (db) => {
    const [userRow] = await db
      .select({ id: users.id, name: users.name })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!userRow) {
      ensuredProfileAt.delete(userId);
      throw new CaptainAccountGoneError(userId);
    }

    const resolvedName =
      displayName || userRow.name?.trim() || PLACEHOLDER_DISPLAY_NAME;

    await db
      .insert(profiles)
      .values({
        id: userId,
        displayName: resolvedName,
      })
      .onConflictDoNothing();

    await db
      .insert(userSettings)
      .values({ userId, theme: "system" })
      .onConflictDoNothing();

    markProfileEnsured(userId);
  }).finally(() => {
    ensureInflight.delete(userId);
  });

  ensureInflight.set(userId, work);
  await work;
}

/**
 * Bridge and bar-stats reads. Creates the profile shell when the users row
 * exists. A missing users row throws `PROFILE_NOT_FOUND` for the caller to
 * map (page → sign-in, API → 401) outside `unstable_cache`.
 */
export async function ensureCaptainProfileForRead(
  userId: string,
): Promise<void> {
  try {
    await ensureCaptainProfileShell(userId);
  } catch (error) {
    if (error instanceof CaptainAccountGoneError) {
      throw new Error("PROFILE_NOT_FOUND");
    }
    throw error;
  }
}

/**
 * Best-effort shell bootstrap — never throws to callers that must not fail
 * (sign-in callback, page soft-fail paths).
 * Returns false when the account is gone or the ensure failed.
 */
export async function ensureCaptainProfileShellSafe(
  userId: string,
  options?: { displayName?: string },
): Promise<boolean> {
  try {
    await ensureCaptainProfileShell(userId, options);
    return true;
  } catch (error) {
    if (error instanceof CaptainAccountGoneError) {
      logger.info("profile.ensure_shell_account_gone", { userId });
      return false;
    }
    const formatted = formatDbErrorForLog(error);
    logger.error("profile.ensure_shell_failed", {
      userId,
      message: formatted.message,
      code: formatted.code,
    });
    return false;
  }
}

/** Detect FK failures from missing profiles / users shells. */
export function isProfileShellFkError(error: unknown): boolean {
  if (error instanceof CaptainAccountGoneError) return true;
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : String(error ?? "");
  const causeMessage =
    error &&
    typeof error === "object" &&
    "cause" in error &&
    error.cause instanceof Error
      ? error.cause.message
      : "";
  const haystack = `${message}\n${causeMessage}`.toLowerCase();
  return (
    haystack.includes("user_settings_user_id_profiles_id_fk") ||
    haystack.includes("profiles_id_users_id_fk") ||
    haystack.includes("violates foreign key constraint") ||
    (haystack.includes("failed query") &&
      (haystack.includes("user_settings") || haystack.includes("profiles")))
  );
}

/**
 * Run a tenant DB write after ensuring profile shells exist.
 * On FK failure (missing shell race), re-ensure via service DB and retry once.
 * Deleted accounts throw CaptainAccountGoneError (API → 401), never raw FK 500s.
 */
export async function withEnsuredUserSettingsWrite<T>(
  userId: string,
  fn: (db: CaptainDb) => Promise<T>,
  options?: { displayName?: string },
): Promise<T> {
  await ensureCaptainProfileShell(userId, options);

  try {
    return await withUserDb(userId, fn);
  } catch (error) {
    if (!isProfileShellFkError(error)) {
      throw error;
    }
    if (error instanceof CaptainAccountGoneError) {
      throw error;
    }
    logger.error("profile.settings_write_fk_retry", {
      userId,
      message: error instanceof Error ? error.message : String(error),
    });
    await ensureCaptainProfileShell(userId, { ...options, force: true });
    return await withUserDb(userId, fn);
  }
}
