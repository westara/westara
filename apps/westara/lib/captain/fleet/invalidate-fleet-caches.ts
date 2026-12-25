import "server-only";

/**
 * Bust short-lived unstable_cache entries for fleet/bridge after mutations
 * (import, rebuild, logbook writes). Without this, bar-stats can keep reporting
 * `hasFleetData: false` for up to ~30s after a successful seed/import.
 * `FamilyWealthOnboardingSnapshot.hasPortfolio` rides `bridge-page-*`
 * (via getBridgePageData). Call after the tenant transaction commits.
 *
 * Important (Next 16): `revalidateTag(tag, "max")` is stale-while-revalidate —
 * the next visit still serves the previous payload while revalidating in the
 * background. Portfolio mutations need read-your-own-writes, so we expire tags
 * immediately (`expire: 0`) and also revalidate the captain pages that embed
 * the cached data.
 */
type RevalidateTagFn = (
  tag: string,
  profile?: "max" | "default" | { expire?: number },
) => void;
type RevalidatePathFn = (path: string, type?: "page" | "layout") => void;

function bustFleetBridgeTags(
  revalidateTag: RevalidateTagFn,
  revalidatePath: RevalidatePathFn,
  userId: string,
): void {
  // Immediate expire — not "max" (SWR would keep sold positions on /fleet).
  revalidateTag(`fleet-page-${userId}`, { expire: 0 });
  revalidateTag(`bridge-page-${userId}`, { expire: 0 });
  revalidateTag(`bridge-bar-${userId}`, { expire: 0 });
  revalidatePath("/fleet", "page");
  revalidatePath("/accounts", "page");
  revalidatePath("/log", "page");
  revalidatePath("/bridge", "page");
  revalidatePath("/(captain)", "layout");
}

export function revalidateFleetBridgeCaches(userId: string): void {
  void import("next/cache").then((mod) => {
    const { revalidateTag, revalidatePath } = mod as unknown as {
      revalidateTag: RevalidateTagFn;
      revalidatePath: RevalidatePathFn;
    };
    bustFleetBridgeTags(revalidateTag, revalidatePath, userId);
  });
}

/** Awaitable bust for request handlers that must return after invalidation. */
export async function revalidateFleetBridgeCachesAsync(
  userId: string,
): Promise<void> {
  const { revalidateTag, revalidatePath } = (await import(
    "next/cache"
  )) as unknown as {
    revalidateTag: RevalidateTagFn;
    revalidatePath: RevalidatePathFn;
  };
  bustFleetBridgeTags(revalidateTag, revalidatePath, userId);
}

/**
 * Expire both the signed-in actor and household data-owner tags.
 * getFleetPageData / bar-stats key off the session user id.
 */
export async function revalidateFleetBridgeCachesForActorAndOwner(
  actorUserId: string,
  dataUserId: string,
): Promise<void> {
  await revalidateFleetBridgeCachesAsync(actorUserId);
  if (dataUserId !== actorUserId) {
    await revalidateFleetBridgeCachesAsync(dataUserId);
  }
}
