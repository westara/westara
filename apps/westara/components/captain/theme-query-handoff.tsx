"use client";

import { useEffect, useRef } from "react";

import {
  CAPTAIN_THEME_QUERY_PARAM,
  parseThemePreference,
} from "@/lib/captain/theme/theme-preference-shared";
import { useCaptainThemeContext } from "@/providers/captain-theme-context";

/**
 * One-shot: if the URL carries ?theme= (marketing → app handoff), always apply
 * paint + persist (even when preference already matches — avoids stale html class)
 * and strip the param so reloads stay clean.
 */
export function ThemeQueryHandoff() {
  const { setTheme } = useCaptainThemeContext();
  const didRun = useRef(false);

  useEffect(() => {
    if (didRun.current || typeof window === "undefined") return;
    didRun.current = true;

    const url = new URL(window.location.href);
    const theme = parseThemePreference(
      url.searchParams.get(CAPTAIN_THEME_QUERY_PARAM),
    );
    if (!theme) return;

    // Unconditional: setTheme always re-applies html class + storage/cookie.
    setTheme(theme);

    url.searchParams.delete(CAPTAIN_THEME_QUERY_PARAM);
    const next =
      url.pathname +
      (url.searchParams.toString() ? `?${url.searchParams.toString()}` : "") +
      url.hash;
    window.history.replaceState({}, "", next);
  }, [setTheme]);

  return null;
}
