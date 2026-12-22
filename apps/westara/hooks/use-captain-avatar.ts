"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

import { captainFetchJson } from "@/lib/api/captain-fetch-shared";

/** Prefix for avatar queries — always include userId as the next segment. */
export const CAPTAIN_AVATAR_QUERY_ROOT = "captain-avatar" as const;

export function captainAvatarQueryKey(userId: string) {
  return [CAPTAIN_AVATAR_QUERY_ROOT, userId] as const;
}

type AvatarGetResponse = {
  ok?: boolean;
  image?: string | null;
};

/**
 * Lazy profile photo for shell chrome — avoids embedding data URLs in layout RSC.
 * Key is user-scoped so logout → login cannot flash the previous captain's photo
 * (QueryProvider lives in the root layout and survives soft navigation).
 */
export function useCaptainAvatarImage(userId: string | null | undefined) {
  const id = userId?.trim() || "";
  return useQuery({
    queryKey: captainAvatarQueryKey(id || "anonymous"),
    queryFn: async (): Promise<string | null> => {
      const data = await captainFetchJson<AvatarGetResponse>(
        "/api/settings/profile/avatar",
      );
      return data.image?.trim() || null;
    },
    enabled: Boolean(id),
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    // Avatar is optional chrome — one retry is enough; don't thrash on 401.
    retry: 1,
  });
}

/** Seed the shell avatar cache after Profile upload/remove (no refetch). */
export function useCaptainAvatarCache(userId: string | null | undefined) {
  const queryClient = useQueryClient();
  const id = userId?.trim() || "";

  const seed = useCallback(
    (image: string | null) => {
      const next = image?.trim() || null;
      if (id) {
        queryClient.setQueryData<string | null>(
          captainAvatarQueryKey(id),
          next,
        );
        return;
      }
      // Session id not ready yet — patch any live avatar caches (one user max).
      queryClient.setQueriesData<string | null>(
        { queryKey: [CAPTAIN_AVATAR_QUERY_ROOT] },
        next,
      );
    },
    [id, queryClient],
  );

  return { seed };
}

/** Remove every captain-avatar cache entry (sign-out). */
export function clearAllCaptainAvatarQueries(
  queryClient: ReturnType<typeof useQueryClient>,
): void {
  queryClient.removeQueries({ queryKey: [CAPTAIN_AVATAR_QUERY_ROOT] });
}
