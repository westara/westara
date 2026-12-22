import "server-only";

import { eq } from "drizzle-orm";

import {
  AvatarImageError,
  normalizeStoredAvatarDataUrl,
} from "@/lib/captain/profile/avatar-shared";
import { revalidateCaptainAvatarPage } from "@/lib/captain/profile/invalidate-profile-caches";
import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";

/**
 * Read profile photo only — not part of lightweight display-identity cache
 * so captain layout flight stays small. Prefer client GET for shell chrome.
 */
export async function getCaptainAvatar(userId: string): Promise<string | null> {
  const row = await withServiceDb(async (db) => {
    const [found] = await db
      .select({ image: users.image })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    return found ?? null;
  });
  return row?.image?.trim() || null;
}

/**
 * Persist profile photo on Auth.js `users.image` (compressed data URL or null).
 * Does not put the payload in the JWT — shell loads via GET + React Query.
 */
export async function updateCaptainAvatar(
  userId: string,
  image: string | null,
): Promise<string | null> {
  let stored: string | null = null;
  if (image !== null) {
    try {
      stored = normalizeStoredAvatarDataUrl(image);
    } catch (error) {
      if (error instanceof AvatarImageError) {
        if (error.code === "TOO_LARGE") throw new Error("AVATAR_TOO_LARGE");
        if (error.code === "INVALID_TYPE")
          throw new Error("AVATAR_INVALID_TYPE");
        if (error.code === "EMPTY") throw new Error("AVATAR_EMPTY");
        throw new Error("AVATAR_INVALID");
      }
      throw error;
    }
  }

  const updated = await withServiceDb(async (db) => {
    const [row] = await db
      .update(users)
      .set({ image: stored })
      .where(eq(users.id, userId))
      .returning({ id: users.id, image: users.image });
    return row ?? null;
  });

  if (!updated) {
    throw new Error("PROFILE_NOT_FOUND");
  }

  await revalidateCaptainAvatarPage(userId);
  return updated.image ?? null;
}
