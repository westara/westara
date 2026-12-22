"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";

import {
  persistCaptainThemePreference,
  readCaptainThemePreferenceClient,
} from "@/lib/captain/theme/theme-preference-client";
import {
  type CaptainResolvedTheme,
  type CaptainThemePreference,
  type CaptainThemeState,
  resolveCaptainInitialClientThemeState,
  resolveCaptainThemeClass,
} from "@/lib/captain/theme/theme-preference-shared";

export type CaptainThemeContextValue = {
  preference: CaptainThemePreference;
  resolvedTheme: "dark" | "light";
  mounted: boolean;
  setTheme: (theme: CaptainThemePreference) => void;
};

const CaptainThemeContext = createContext<CaptainThemeContextValue | null>(
  null,
);

function getSystemPrefersDark(): boolean {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function getDomResolvedTheme(): CaptainResolvedTheme | null {
  if (document.documentElement.classList.contains("dark")) return "dark";
  if (document.documentElement.classList.contains("light")) return "light";
  return null;
}

function applyResolvedClass(resolved: "dark" | "light") {
  const root = document.documentElement;
  root.classList.remove("light", "dark");
  root.classList.add(resolved);
  root.style.colorScheme = resolved;
}

export type CaptainThemeInitialSnapshot = {
  preference: CaptainThemePreference;
  resolvedTheme: "dark" | "light";
};

/**
 * Theme preference + resolved light/dark class.
 *
 * Hydration contract:
 * - First client render uses the SSR `initialSnapshot` only (matches HTML).
 * - `mounted` is false during the hydration pass (`getServerSnapshot`), then
 *   true — that post-hydration render applies localStorage / system preference
 *   via `resolveCaptainInitialClientThemeState` (prefers bootstrap DOM class).
 * - The blocking bootstrap script already sets `html.light|dark` for CSS before
 *   paint, so chrome tokens stay correct while React state catches up.
 */
export function CaptainThemeContextProvider({
  children,
  initialSnapshot,
}: {
  children: React.ReactNode;
  initialSnapshot: CaptainThemeInitialSnapshot;
}) {
  const [themeState, setThemeState] = useState<CaptainThemeState>(() => ({
    preference: initialSnapshot.preference,
    resolvedTheme: initialSnapshot.resolvedTheme,
  }));
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const [hasSyncedClientTheme, setHasSyncedClientTheme] = useState(false);
  const { preference, resolvedTheme } = themeState;

  // Post-hydration only: never run during the SSR/hydration pass (mounted=false).
  // Single resolution path shared with tests (`resolveCaptainInitialClientThemeState`).
  if (mounted && !hasSyncedClientTheme) {
    const next = resolveCaptainInitialClientThemeState({
      storedPreference: readCaptainThemePreferenceClient(),
      initialSnapshot: {
        preference: initialSnapshot.preference,
        resolvedTheme: initialSnapshot.resolvedTheme,
      },
      domResolvedTheme: getDomResolvedTheme(),
      prefersDark: getSystemPrefersDark(),
    });
    setHasSyncedClientTheme(true);
    if (
      themeState.preference !== next.preference ||
      themeState.resolvedTheme !== next.resolvedTheme
    ) {
      setThemeState(next);
    }
  }

  const setTheme = useCallback((next: CaptainThemePreference) => {
    const resolved = resolveCaptainThemeClass(next, getSystemPrefersDark());
    setThemeState({ preference: next, resolvedTheme: resolved });
    persistCaptainThemePreference(next);
    applyResolvedClass(resolved);
  }, []);

  // Align document class + cookie with the already-synced React state (one path).
  useLayoutEffect(() => {
    if (!hasSyncedClientTheme) return;

    if (getDomResolvedTheme() !== resolvedTheme) {
      applyResolvedClass(resolvedTheme);
    }

    // Seed storage/cookie when client preference differs from SSR snapshot
    // so the next document load SSR-matches localStorage/bootstrap.
    if (preference !== initialSnapshot.preference) {
      persistCaptainThemePreference(preference);
    }
  }, [
    hasSyncedClientTheme,
    preference,
    resolvedTheme,
    initialSnapshot.preference,
  ]);

  useEffect(() => {
    if (preference !== "system") return;

    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      const resolved = resolveCaptainThemeClass("system", media.matches);
      setThemeState((current) => ({
        ...current,
        resolvedTheme: resolved,
      }));
      applyResolvedClass(resolved);
    };

    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [preference]);

  const value = useMemo(
    () => ({ preference, resolvedTheme, mounted, setTheme }),
    [preference, resolvedTheme, mounted, setTheme],
  );

  return (
    <CaptainThemeContext.Provider value={value}>
      {children}
    </CaptainThemeContext.Provider>
  );
}

export function useCaptainThemeContext(): CaptainThemeContextValue {
  const ctx = useContext(CaptainThemeContext);
  if (!ctx) {
    throw new Error("useCaptainThemeContext must be used within ThemeProvider");
  }
  return ctx;
}
