import "server-only";

import { logger } from "@/lib/logger";

/**
 * Bust short-lived `unstable_cache` entries for captain profile / display
 * identity after `updateCaptainProfile` (covers profile PATCH and onboarding
 * profile writes that go through that function).
 *
 * Onboarding complete / ops reopen still expire the same tags inline alongside
 * `onboarding-status-*`; they do not call this helper.
 *
 * Without this, PATCH /api/settings/profile can write a new display name then
 * immediately re-read a stale cached profile for up to ~60s — the client
 * applies that payload and the name field appears not to save.
 *
 * Important (Next 16): `revalidateTag(tag, "max")` is stale-while-revalidate.
 * Profile mutations need read-your-own-writes, so we expire tags immediately
 * (`expire: 0`) and revalidate the shell layout + profile page.
 *
 * The PATCH response still uses `getCaptainProfile(userId, { fresh: true })` so
 * the form is correct even if tag bust fails. Shell chrome also seeds an
 * in-memory overlay (`seedCaptainDisplayNameChrome`) and display identity is
 * no longer `unstable_cache`'d, so the header menu does not wait on tags.
 */

type RevalidateTagFn = (
  tag: string,
  profile?: "max" | "default" | { expire?: number },
) => void;
type RevalidatePathFn = (path: string, type?: "page" | "layout") => void;

function bustCaptainProfileTags(
  revalidateTag: RevalidateTagFn,
  revalidatePath: RevalidatePathFn,
  userId: string,
): void {
  revalidateTag(`captain-profile-${userId}`, { expire: 0 });
  revalidateTag(`captain-display-${userId}`, { expire: 0 });
  revalidatePath("/settings/profile", "page");
  revalidatePath("/settings/profile", "layout");
  revalidatePath("/", "layout");
  // Übersicht scopes the wealth line from the saved focus.
  revalidatePath("/bridge", "page");
}

/** Awaitable bust for request handlers that must return after invalidation. */
export async function revalidateCaptainProfileCaches(
  userId: string,
): Promise<void> {
  try {
    const { revalidateTag, revalidatePath } = (await import(
      "next/cache"
    )) as unknown as {
      revalidateTag: RevalidateTagFn;
      revalidatePath: RevalidatePathFn;
    };
    bustCaptainProfileTags(revalidateTag, revalidatePath, userId);
  } catch (error) {
    // Best-effort outside Next request contexts (scripts/tests) and if cache
    // APIs throw — form still uses a fresh profile read after write.
    logger.warn("profile.cache_revalidate_failed", {
      userId,
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * Avatar writes do not change lean CaptainProfile / display-identity tags —
 * only the profile page SSR (`initialImage`) needs a path refresh.
 */
export async function revalidateCaptainAvatarPage(
  userId: string,
): Promise<void> {
  try {
    const { revalidatePath } = (await import("next/cache")) as unknown as {
      revalidatePath: RevalidatePathFn;
    };
    revalidatePath("/settings/profile", "page");
  } catch (error) {
    logger.warn("profile.avatar_cache_revalidate_failed", {
      userId,
      message: error instanceof Error ? error.message : String(error),
    });
  }
}
