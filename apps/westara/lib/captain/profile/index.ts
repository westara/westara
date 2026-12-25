import "server-only";

import { eq } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { getEmailNotesConsent } from "@/lib/captain/comms/email-notes-consent";
import { EMPTY_EMAIL_NOTES_CONSENT } from "@/lib/captain/comms/email-notes-consent-shared";
import {
  type CaptainFocus,
  normalizeCaptainFocus,
} from "@/lib/captain/core/captain-focus-shared";
import { SUPPORTED_CURRENCIES } from "@/lib/captain/fx/fx-shared";
import {
  CaptainAccountGoneError,
  ensureCaptainProfileShell,
} from "@/lib/captain/profile/ensure-captain-profile";
import { revalidateCaptainProfileCaches } from "@/lib/captain/profile/invalidate-profile-caches";
import type { CaptainProfile } from "@/lib/captain/profile/profile-shared";
import { isValidIanaTimezone } from "@/lib/captain/profile/timezone-shared";
import { storedCaptainDisplayName } from "@/lib/captain/profile/user-display";
import {
  type CaptainTheme,
  setCaptainFocus,
} from "@/lib/captain/profile/user-settings";
import { withServiceDb, withUserDb } from "@/lib/db";
import { profiles, userSettings, users } from "@/lib/db/auth-schema";

export { isProfileNotFoundError } from "@/lib/captain/profile/profile-not-found-shared";
export type { CaptainProfile } from "@/lib/captain/profile/profile-shared";

export type CaptainDisplayIdentity = {
  email: string;
  displayName: string;
  /** Portfolio reporting currency for captain money chrome. */
  baseCurrency: string;
};

/**
 * Lightweight identity for shell chrome (sidebar, top bar).
 *
 * Not `unstable_cache`'d: Profile name save must show in the header menu on
 * the next layout read. A 60s SWR window left chrome on the previous name
 * even after `revalidateTag` + `router.refresh()`. Per-request dedupe is
 * unnecessary — the captain layout calls this once.
 */
export async function getCaptainDisplayIdentity(
  userId: string,
): Promise<CaptainDisplayIdentity | null> {
  try {
    return await _getCaptainDisplayIdentityImpl(userId);
  } catch (error) {
    // Neon ErrorEvent must not crash the shell.
    console.error("[profile] display identity", error);
    return null;
  }
}

async function _getCaptainDisplayIdentityImpl(
  userId: string,
): Promise<CaptainDisplayIdentity | null> {
  const [userRow, profileRow] = await Promise.all([
    withServiceDb(async (db) => {
      const [found] = await db
        .select({
          email: users.email,
          name: users.name,
        })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      return found ?? null;
    }),
    withUserDb(userId, async (db) => {
      const [found] = await db
        .select({
          displayName: profiles.displayName,
          baseCurrency: profiles.baseCurrency,
        })
        .from(profiles)
        .where(eq(profiles.id, userId))
        .limit(1);
      return found ?? null;
    }),
  ]);

  if (!userRow) return null;

  return {
    email: userRow.email,
    displayName: storedCaptainDisplayName({
      displayName: profileRow?.displayName,
      name: userRow.name,
    }),
    baseCurrency: profileRow?.baseCurrency ?? "EUR",
  };
}

/**
 * Lean profile for settings + product pages.
 * Photo is never included — load via getCaptainAvatar / GET avatar route
 * so unstable_cache and logbook/reports never embed multi‑KB data URLs.
 */
export async function getCaptainProfile(
  userId: string,
  options?: { fresh?: boolean },
): Promise<CaptainProfile> {
  // Bypass unstable_cache in tests (no Next incremental cache) and after
  // mutations that need read-your-own-writes in the same request.
  if (options?.fresh || process.env.NODE_ENV === "test") {
    return _getCaptainProfileImpl(userId);
  }
  try {
    return await unstable_cache(
      async (u: string): Promise<CaptainProfile> => _getCaptainProfileImpl(u),
      // keyParts + args(uid); tag enables bust after onboarding complete
      ["captain-profile"],
      { revalidate: 60, tags: [`captain-profile-${userId}`] },
    )(userId);
  } catch (error) {
    console.error("[profile] captain profile cache", error);
    return _getCaptainProfileImpl(userId);
  }
}

async function _getCaptainProfileImpl(userId: string): Promise<CaptainProfile> {
  const [userRow, tenantRow, notesConsent] = await Promise.all([
    withServiceDb(async (db) => {
      const [row] = await db
        .select({
          email: users.email,
          name: users.name,
          emailVerified: users.emailVerified,
          passwordHash: users.passwordHash,
        })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      return row ?? null;
    }),
    withUserDb(userId, async (db) => {
      const [[profileRow], [settingsRow]] = await Promise.all([
        db
          .select({
            displayName: profiles.displayName,
            baseCurrency: profiles.baseCurrency,
            timezone: profiles.timezone,
            createdAt: profiles.createdAt,
          })
          .from(profiles)
          .where(eq(profiles.id, userId))
          .limit(1),
        db
          .select({
            theme: userSettings.theme,
            alertEmail: userSettings.alertEmail,
            captainFocus: userSettings.captainFocus,
          })
          .from(userSettings)
          .where(eq(userSettings.userId, userId))
          .limit(1),
      ]);
      return {
        profileRow: profileRow ?? null,
        settingsRow: settingsRow ?? null,
      };
    }),
    getEmailNotesConsent(userId).catch(() => EMPTY_EMAIL_NOTES_CONSENT),
  ]);

  if (!userRow) {
    throw new Error("PROFILE_NOT_FOUND");
  }

  const { profileRow, settingsRow } = tenantRow;
  const rawTheme = settingsRow?.theme;
  const theme: CaptainTheme =
    rawTheme === "light" || rawTheme === "dark" || rawTheme === "system"
      ? rawTheme
      : "system";
  const alertEmail = settingsRow?.alertEmail === true;
  const captainFocus = normalizeCaptainFocus(settingsRow?.captainFocus);

  const displayName = storedCaptainDisplayName({
    displayName: profileRow?.displayName,
    name: userRow.name,
  });

  return {
    email: userRow.email,
    displayName,
    baseCurrency: profileRow?.baseCurrency ?? "EUR",
    timezone: profileRow?.timezone ?? "Europe/Berlin",
    theme,
    alertEmail,
    notesConsent,
    captainFocus,
    hasPassword: Boolean(userRow.passwordHash),
    memberSince: (profileRow?.createdAt ?? new Date()).toISOString(),
    emailVerified: Boolean(userRow.emailVerified),
  };
}

export async function updateCaptainProfile(
  userId: string,
  patch: {
    displayName?: string;
    baseCurrency?: string;
    timezone?: string;
    theme?: CaptainTheme;
    captainFocus?: CaptainFocus;
  },
): Promise<void> {
  const displayName = patch.displayName?.trim();
  const baseCurrency = patch.baseCurrency?.trim().toUpperCase();
  const timezone = patch.timezone?.trim();

  if (displayName !== undefined && displayName.length > 80) {
    throw new Error("DISPLAY_NAME_TOO_LONG");
  }

  if (
    baseCurrency !== undefined &&
    !(SUPPORTED_CURRENCIES as readonly string[]).includes(baseCurrency)
  ) {
    throw new Error("INVALID_CURRENCY");
  }

  if (timezone !== undefined && !isValidIanaTimezone(timezone)) {
    throw new Error("INVALID_TIMEZONE");
  }

  // Profile shell must exist before update/settings upsert (FK + no-op update).
  try {
    await ensureCaptainProfileShell(userId, {
      displayName: displayName ?? "",
    });
  } catch (error) {
    if (error instanceof CaptainAccountGoneError) {
      throw new Error("PROFILE_NOT_FOUND");
    }
    throw error;
  }

  await withUserDb(userId, async (db) => {
    const profilePatch: Partial<{
      displayName: string;
      baseCurrency: string;
      timezone: string;
      updatedAt: Date;
    }> = { updatedAt: new Date() };

    if (displayName !== undefined) profilePatch.displayName = displayName;
    if (baseCurrency !== undefined) profilePatch.baseCurrency = baseCurrency;
    if (timezone !== undefined) profilePatch.timezone = timezone;

    if (Object.keys(profilePatch).length > 1) {
      await db
        .update(profiles)
        .set(profilePatch)
        .where(eq(profiles.id, userId));
    }

    if (patch.theme !== undefined) {
      await db
        .insert(userSettings)
        .values({ userId, theme: patch.theme, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: userSettings.userId,
          set: { theme: patch.theme, updatedAt: new Date() },
        });
    }
  });

  if (patch.captainFocus !== undefined) {
    await setCaptainFocus(userId, patch.captainFocus);
  }

  if (displayName !== undefined) {
    await withServiceDb(async (db) => {
      await db
        .update(users)
        .set({ name: displayName })
        .where(eq(users.id, userId));
    });
  }

  // Read-your-own-writes: PATCH re-fetches profile in the same request, and
  // shell chrome uses captain-display cache. Expire both immediately.
  await revalidateCaptainProfileCaches(userId);
  if (baseCurrency !== undefined) {
    const { revalidateFleetBridgeCachesAsync } = await import(
      "@/lib/captain/fleet/invalidate-fleet-caches"
    );
    await revalidateFleetBridgeCachesAsync(userId);
  }
}
