"use client";

import { captainFetchResult } from "@/lib/api/captain-fetch-shared";
import type { CaptainTheme } from "@/lib/captain/profile/user-settings";
import { useCaptainThemeContext } from "@/providers/captain-theme-context";

export function useCaptainTheme() {
  const { preference, resolvedTheme, mounted, setTheme } =
    useCaptainThemeContext();

  function selectTheme(next: CaptainTheme) {
    // Skip only when preference + resolved already match an explicit light|dark.
    // Re-selecting `system` always re-applies paint (recovers stale html class).
    if (next === preference && next !== "system" && resolvedTheme === next) {
      return;
    }

    const root = document.documentElement;
    root.classList.add("captain-theme-switching");
    setTheme(next);
    window.setTimeout(() => {
      root.classList.remove("captain-theme-switching");
    }, 320);

    // Fire-and-forget persist; optimistic UI already applied. Still send requestId.
    void captainFetchResult("/api/settings/theme", {
      method: "PATCH",
      body: JSON.stringify({ theme: next }),
    }).catch(() => undefined);
  }

  return { preference, resolvedTheme, mounted, selectTheme };
}
