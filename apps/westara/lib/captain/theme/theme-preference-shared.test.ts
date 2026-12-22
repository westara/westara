import { describe, expect, it } from "vitest";

import {
  resolvePrefersDarkFromClientHint,
  resolveShellHtmlSnapshot,
} from "@/lib/captain/theme/shell-html-props-shared";
import {
  DEFAULT_THEME_PREFERENCE,
  normalizeCaptainThemePreference,
  resolveCaptainInitialClientThemeState,
  resolveCaptainThemeClass,
} from "@/lib/captain/theme/theme-preference-shared";

describe("theme-preference-shared", () => {
  it("normalizes theme values", () => {
    expect(normalizeCaptainThemePreference("dark")).toBe("dark");
    expect(normalizeCaptainThemePreference("light")).toBe("light");
    expect(normalizeCaptainThemePreference("system")).toBe("system");
    expect(normalizeCaptainThemePreference("invalid")).toBeNull();
  });

  it("resolves system preference", () => {
    expect(resolveCaptainThemeClass("system", true)).toBe("dark");
    expect(resolveCaptainThemeClass("system", false)).toBe("light");
    expect(resolveCaptainThemeClass("light", true)).toBe("light");
  });

  it("post-hydration: prefers bootstrap DOM class over recomputed system media", () => {
    expect(
      resolveCaptainInitialClientThemeState({
        storedPreference: "system",
        initialSnapshot: {
          preference: "system",
          resolvedTheme: "light",
        },
        domResolvedTheme: "dark",
        prefersDark: false,
      }),
    ).toEqual({
      preference: "system",
      resolvedTheme: "dark",
    });
  });

  it("post-hydration: falls back to preference + media when DOM has no theme class", () => {
    expect(
      resolveCaptainInitialClientThemeState({
        storedPreference: "system",
        initialSnapshot: {
          preference: "dark",
          resolvedTheme: "dark",
        },
        domResolvedTheme: null,
        prefersDark: false,
      }),
    ).toEqual({
      preference: "system",
      resolvedTheme: "light",
    });
  });

  it("post-hydration: uses localStorage preference over SSR snapshot", () => {
    expect(
      resolveCaptainInitialClientThemeState({
        storedPreference: "light",
        initialSnapshot: {
          preference: "dark",
          resolvedTheme: "dark",
        },
        domResolvedTheme: "light",
        prefersDark: true,
      }),
    ).toEqual({
      preference: "light",
      resolvedTheme: "light",
    });
  });

  it("post-hydration: explicit preference wins over stale DOM class", () => {
    // LS/cookie say light but FOUC left html.dark — recompute from preference.
    expect(
      resolveCaptainInitialClientThemeState({
        storedPreference: "light",
        initialSnapshot: {
          preference: "dark",
          resolvedTheme: "dark",
        },
        domResolvedTheme: "dark",
        prefersDark: true,
      }),
    ).toEqual({
      preference: "light",
      resolvedTheme: "light",
    });
  });

  it("builds SSR html snapshot from cookies", () => {
    expect(
      resolveShellHtmlSnapshot({
        themeCookie: "light",
        sidebarCookie: "1",
        prefersDark: true,
      }),
    ).toEqual({
      themePreference: "light",
      themeClass: "light",
      sidebarCollapsed: "1",
    });
  });

  it("defaults to system → light when theme cookie missing and media light", () => {
    const snap = resolveShellHtmlSnapshot({
      prefersDark: false,
    });
    expect(snap.themePreference).toBe(DEFAULT_THEME_PREFERENCE);
    expect(snap.themeClass).toBe("light");
  });

  it("defaults to system → dark when media prefers dark", () => {
    const snap = resolveShellHtmlSnapshot({
      prefersDark: true,
    });
    expect(snap.themePreference).toBe("system");
    expect(snap.themeClass).toBe("dark");
  });

  it("prefers theme query handoff over cookie", () => {
    expect(
      resolveShellHtmlSnapshot({
        themeCookie: "dark",
        themeQuery: "light",
        prefersDark: true,
      }),
    ).toEqual({
      themePreference: "light",
      themeClass: "light",
      sidebarCollapsed: null,
    });
  });

  it("reads client color-scheme hints (unknown → light)", () => {
    expect(resolvePrefersDarkFromClientHint("light")).toBe(false);
    expect(resolvePrefersDarkFromClientHint("dark")).toBe(true);
    expect(resolvePrefersDarkFromClientHint(null)).toBe(false);
  });
});
