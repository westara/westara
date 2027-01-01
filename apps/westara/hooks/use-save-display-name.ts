"use client";

import { useSession } from "next-auth/react";
import { useCallback } from "react";

import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { seedCaptainDisplayNameChrome } from "@/lib/captain/profile/display-name-chrome-shared";
import { givenDisplayName } from "@/lib/captain/profile/placeholder-name-shared";
import type { CaptainProfile } from "@/lib/captain/profile/profile-shared";

/** Longest name the profile takes. */
export const DISPLAY_NAME_MAX_LENGTH = 80;

/** Header, account menu and session show the new name without a reload. */
export function useShowDisplayName() {
  const { data: session, update } = useSession();
  const userId = session?.user?.id?.trim();
  return useCallback(
    async (name: string) => {
      if (userId) seedCaptainDisplayNameChrome(userId, name);
      try {
        await update({ name });
      } catch {
        // Session refresh is best-effort; the profile is already saved.
      }
    },
    [update, userId],
  );
}

/** Saves only the name. Throws when the server did not take it. */
export function useSaveDisplayName() {
  const showDisplayName = useShowDisplayName();
  return useCallback(
    async (typed: string) => {
      const data = await captainFetchJson<{ profile?: CaptainProfile }>(
        "/api/settings/profile",
        {
          method: "PATCH",
          body: JSON.stringify({ displayName: typed.trim() }),
        },
      );
      await showDisplayName(
        givenDisplayName(data.profile?.displayName) || typed.trim(),
      );
    },
    [showDisplayName],
  );
}
