import { describe, expect, it } from "vitest";

import {
  appendThemePreferenceSetCookieHeaders,
  buildThemeBootstrapScriptSource,
  buildThemePreferenceCookieString,
  buildThemePreferenceCookieWriteStrings,
  buildThemePreferenceHostOnlyClearCookieString,
  DEFAULT_THEME_PREFERENCE,
  lastValidThemeCookieValue,
  mergeThemeIntoSearch,
  mergeThemeOntoSearchParams,
  nextBinaryThemeFromResolved,
  nextThemePreferenceCycle,
  parseThemePreference,
  parseThemePreferenceFromCookieString,
  resolvePrefersDarkFromClientHint,
  resolveThemeClass,
  resolveThemeCookieDomain,
  resolveThemeCookieSetAttributes,
  resolveThemeFromQueryAndCookie,
  resolveThemePreferenceFromSources,
  resolveThemeShellSnapshot,
  withThemeQueryParam,
} from "./theme-shared";

describe("theme-shared policy", () => {
  it("parses preference values", () => {
    expect(parseThemePreference("dark")).toBe("dark");
    expect(parseThemePreference("LIGHT")).toBe("light");
    expect(lastValidThemeCookieValue(["dark", "system"])).toBe("system");
    expect(lastValidThemeCookieValue(["light", "nope"])).toBe("light");
    expect(parseThemePreference("system")).toBe("system");
    expect(parseThemePreference("nope")).toBeNull();
  });

  it("resolves system with light fallback when media unknown (prefersDark false)", () => {
    expect(resolveThemeClass("system", true)).toBe("dark");
    expect(resolveThemeClass("system", false)).toBe("light");
    expect(resolveThemeClass("light", true)).toBe("light");
  });

  it("defaults shell snapshot to system → light when cookie missing and prefersDark false", () => {
    expect(
      resolveThemeShellSnapshot({
        prefersDark: false,
      }),
    ).toEqual({
      themePreference: DEFAULT_THEME_PREFERENCE,
      themeClass: "light",
    });
  });

  it("defaults shell snapshot to system → dark when prefersDark true", () => {
    expect(
      resolveThemeShellSnapshot({
        prefersDark: true,
      }),
    ).toEqual({
      themePreference: "system",
      themeClass: "dark",
    });
  });

  it("prefers theme query over cookie for handoff", () => {
    expect(
      resolveThemeShellSnapshot({
        themeCookie: "dark",
        themeQuery: "light",
        prefersDark: true,
      }),
    ).toEqual({
      themePreference: "light",
      themeClass: "light",
    });
  });

  it("binary toggle flips resolved appearance only", () => {
    expect(nextBinaryThemeFromResolved("dark")).toBe("light");
    expect(nextBinaryThemeFromResolved("light")).toBe("dark");
  });

  it("segmented cycle is dark → light → system", () => {
    expect(nextThemePreferenceCycle("dark")).toBe("light");
    expect(nextThemePreferenceCycle("light")).toBe("system");
    expect(nextThemePreferenceCycle("system")).toBe("dark");
  });

  it("client-hint unknown → light (prefersDark false)", () => {
    expect(resolvePrefersDarkFromClientHint("light")).toBe(false);
    expect(resolvePrefersDarkFromClientHint("dark")).toBe(true);
    expect(resolvePrefersDarkFromClientHint(null)).toBe(false);
    expect(resolvePrefersDarkFromClientHint(undefined)).toBe(false);
  });

  it("resolves parent domain cookie for westara.io hosts only", () => {
    expect(resolveThemeCookieDomain("www.westara.io")).toBe(".westara.io");
    expect(resolveThemeCookieDomain("app.westara.io")).toBe(".westara.io");
    expect(resolveThemeCookieDomain("westara.io")).toBe(".westara.io");
    expect(resolveThemeCookieDomain("localhost")).toBeUndefined();
    expect(resolveThemeCookieDomain("westara-marketing.vercel.app")).toBe(
      undefined,
    );
  });

  it("builds cookie string with domain + secure on production host", () => {
    const cookie = buildThemePreferenceCookieString("light", {
      hostname: "www.westara.io",
    });
    expect(cookie).toContain("captain-theme-preference=light");
    expect(cookie).toContain("domain=.westara.io");
    expect(cookie).toContain("secure");
    expect(cookie).toContain("samesite=lax");
  });

  it("builds host-only cookie on localhost without secure domain", () => {
    const cookie = buildThemePreferenceCookieString("system", {
      hostname: "localhost",
      secure: false,
    });
    expect(cookie).toContain("captain-theme-preference=system");
    expect(cookie).not.toContain("domain=");
    expect(cookie).not.toContain("secure");
  });

  it("merges theme into search without clobbering existing theme", () => {
    expect(mergeThemeIntoSearch(null, "light")).toBe("?theme=light");
    expect(mergeThemeIntoSearch("?q=help", "dark")).toBe("?q=help&theme=dark");
    expect(mergeThemeIntoSearch("?theme=system&q=a", "light")).toBe(
      "?theme=system&q=a",
    );
  });

  it("appends theme to absolute and relative hrefs", () => {
    expect(withThemeQueryParam("https://www.westara.io/", "light")).toBe(
      "https://www.westara.io/?theme=light",
    );
    expect(withThemeQueryParam("/welcome", "dark")).toBe("/welcome?theme=dark");
    expect(withThemeQueryParam("/login?theme=system", "light")).toBe(
      "/login?theme=system",
    );
  });

  it("resolves Set-Cookie attributes for edge handoff", () => {
    expect(
      resolveThemeCookieSetAttributes({
        hostname: "app.westara.io",
        isHttps: true,
      }),
    ).toMatchObject({
      domain: ".westara.io",
      secure: true,
      sameSite: "lax",
    });
    expect(
      resolveThemeCookieSetAttributes({
        hostname: "localhost",
        isHttps: false,
      }),
    ).toMatchObject({
      path: "/",
      sameSite: "lax",
    });
    expect(
      resolveThemeCookieSetAttributes({
        hostname: "localhost",
        isHttps: false,
      }).domain,
    ).toBeUndefined();
  });

  it("clears host-only cookie (secure + non-secure) before writing preference", () => {
    const clearPlain = buildThemePreferenceHostOnlyClearCookieString({
      secure: false,
    });
    expect(clearPlain).toContain("max-age=0");
    expect(clearPlain).not.toContain("domain=");
    expect(clearPlain).not.toContain("secure");

    const writes = buildThemePreferenceCookieWriteStrings("light", {
      hostname: "www.westara.io",
      secure: true,
    });
    // non-Secure clear + Secure clear + Domain value
    expect(writes).toHaveLength(3);
    expect(writes[0]).toBe(clearPlain);
    expect(writes[1]).toContain("secure");
    expect(writes[1]).toContain("max-age=0");
    expect(writes[2]).toContain("domain=.westara.io");
    expect(writes[2]).toContain("captain-theme-preference=light");
  });

  it("appends multiple Set-Cookie headers (bypasses name Map)", () => {
    const headers = new Headers();
    appendThemePreferenceSetCookieHeaders(headers, "dark", {
      hostname: "app.westara.io",
      secure: true,
    });
    const setCookies =
      typeof headers.getSetCookie === "function"
        ? headers.getSetCookie()
        : (headers.get("set-cookie")?.split(/,(?=[^;]+?=)/) ?? []);
    expect(setCookies.length).toBeGreaterThanOrEqual(2);
    expect(setCookies.some((c) => c.includes("max-age=0"))).toBe(true);
    expect(
      setCookies.some(
        (c) =>
          c.includes("captain-theme-preference=dark") &&
          c.includes("domain=.westara.io"),
      ),
    ).toBe(true);
  });

  it("merges theme onto redirect search params without clobber", () => {
    const params = new URLSearchParams("callbackUrl=%2Fbridge");
    expect(mergeThemeOntoSearchParams(params, "light")).toBe(true);
    expect(params.get("theme")).toBe("light");
    expect(mergeThemeOntoSearchParams(params, "dark")).toBe(false);
    expect(params.get("theme")).toBe("light");
  });

  it("resolves theme from query then cookie", () => {
    expect(resolveThemeFromQueryAndCookie("light", "dark")).toBe("light");
    expect(resolveThemeFromQueryAndCookie(null, "system")).toBe("system");
    expect(resolveThemeFromQueryAndCookie("nope", null)).toBeNull();
  });

  it("parses multi theme cookies preferring last valid value", () => {
    expect(
      parseThemePreferenceFromCookieString(
        "captain-theme-preference=dark; foo=1; captain-theme-preference=light",
      ),
    ).toBe("light");
    expect(
      parseThemePreferenceFromCookieString(
        "captain-theme-preference=light; captain-theme-preference=dark",
      ),
    ).toBe("dark");
    expect(parseThemePreferenceFromCookieString("other=1")).toBeNull();
  });

  it("resolves preference query over localStorage (handoff wins)", () => {
    expect(
      resolveThemePreferenceFromSources({
        queryValue: "light",
        localStorageValue: "dark",
        cookieValue: "system",
      }),
    ).toBe("light");
    expect(
      resolveThemePreferenceFromSources({
        localStorageValue: "dark",
        cookieValue: "light",
      }),
    ).toBe("dark");
  });

  it("bootstrap source prefers query before localStorage", () => {
    const src = buildThemeBootstrapScriptSource();
    const queryIdx = src.indexOf('searchParams.get("theme")');
    const lsIdx = src.indexOf("localStorage.getItem(k)");
    expect(queryIdx).toBeGreaterThan(-1);
    expect(lsIdx).toBeGreaterThan(-1);
    expect(queryIdx).toBeLessThan(lsIdx);
  });

  it("probes system color-scheme before matchMedia so WebKit is not poisoned", () => {
    const src = buildThemeBootstrapScriptSource();
    const systemIdx = src.indexOf('if(pref==="system")');
    const probeIdx = src.indexOf('colorScheme="light dark"');
    const flushIdx = src.indexOf("offsetWidth");
    const mediaIdx = src.indexOf("matchMedia");
    expect(systemIdx).toBeGreaterThan(-1);
    expect(probeIdx).toBeGreaterThan(systemIdx);
    expect(flushIdx).toBeGreaterThan(probeIdx);
    expect(flushIdx).toBeLessThan(mediaIdx);
  });
});
