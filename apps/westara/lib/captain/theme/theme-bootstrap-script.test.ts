import { describe, expect, it } from "vitest";

import { resolveCaptainThemePreferenceFromSources } from "@/lib/captain/theme/theme-bootstrap-script";
import { DEFAULT_THEME_PREFERENCE } from "@/lib/captain/theme/theme-preference-shared";

describe("theme-bootstrap-script", () => {
  it("prefers query handoff over localStorage", () => {
    expect(
      resolveCaptainThemePreferenceFromSources({
        queryValue: "light",
        localStorageValue: "dark",
        domPreference: "system",
        prefersDark: true,
      }),
    ).toEqual({ preference: "light", resolvedTheme: "light" });
  });

  it("prefers localStorage over dom dataset when no query", () => {
    expect(
      resolveCaptainThemePreferenceFromSources({
        localStorageValue: "light",
        domPreference: "dark",
        prefersDark: true,
      }),
    ).toEqual({ preference: "light", resolvedTheme: "light" });
  });

  it("falls back to dom dataset then system default", () => {
    expect(
      resolveCaptainThemePreferenceFromSources({
        domPreference: "system",
        prefersDark: false,
      }),
    ).toEqual({ preference: "system", resolvedTheme: "light" });

    expect(
      resolveCaptainThemePreferenceFromSources({
        prefersDark: false,
      }),
    ).toEqual({
      preference: DEFAULT_THEME_PREFERENCE,
      resolvedTheme: "light",
    });
  });

  it("matches client read priority when localStorage and dataset disagree", () => {
    expect(
      resolveCaptainThemePreferenceFromSources({
        localStorageValue: "dark",
        domPreference: "light",
        prefersDark: false,
      }),
    ).toEqual({ preference: "dark", resolvedTheme: "dark" });
  });
});
