import { describe, expect, it } from "vitest";

import {
  buildCaptainPwaLoginHref,
  buildCaptainSignOutCallbackUrl,
  buildPwaDisplaySetCookie,
  CAPTAIN_PWA_DISPLAY_BOOTSTRAP_SCRIPT,
  CAPTAIN_PWA_DISPLAY_COOKIE,
  CAPTAIN_PWA_DISPLAY_VALUE,
  captainAuthBrandHomeHref,
  captainAuthPublicNavHref,
  isCaptainPwaDisplayCookie,
  isCaptainPwaSourceQuery,
  isCaptainStandaloneDisplayModeHeader,
  isCaptainStandaloneRequest,
  parseSourceQueryFromCallbackUrl,
  resolveAuthConversionBrandHref,
  resolveSignOutCallbackUrl,
  signedOutPathForStandalonePwa,
  withCaptainPwaSourcePath,
} from "./pwa-display-shared";

describe("pwa-display-shared", () => {
  it("recognizes the standalone display cookie", () => {
    expect(isCaptainPwaDisplayCookie("standalone")).toBe(true);
    expect(isCaptainPwaDisplayCookie(" STANDALONE ")).toBe(true);
    expect(isCaptainPwaDisplayCookie("browser")).toBe(false);
    expect(isCaptainPwaDisplayCookie(undefined)).toBe(false);
  });

  it("recognizes the manifest / sign-out source query", () => {
    expect(isCaptainPwaSourceQuery("pwa")).toBe(true);
    expect(isCaptainPwaSourceQuery("PWA")).toBe(true);
    expect(isCaptainPwaSourceQuery("web")).toBe(false);
  });

  it("parses source=pwa from a relative callbackUrl", () => {
    expect(parseSourceQueryFromCallbackUrl("/bridge?source=pwa")).toBe("pwa");
    expect(
      parseSourceQueryFromCallbackUrl("/login?source=pwa&theme=dark"),
    ).toBe("pwa");
    expect(parseSourceQueryFromCallbackUrl("/bridge")).toBeNull();
    expect(parseSourceQueryFromCallbackUrl("not a url %")).toBeNull();
  });

  it("treats source query, nested callback, or standalone display-mode as PWA", () => {
    expect(isCaptainStandaloneRequest({ cookie: "standalone" })).toBe(false);
    expect(isCaptainStandaloneRequest({ sourceQuery: "pwa" })).toBe(true);
    expect(
      isCaptainStandaloneRequest({
        callbackUrl: "/bridge?source=pwa",
      }),
    ).toBe(true);
    expect(
      isCaptainStandaloneRequest({ displayModeHeader: "standalone" }),
    ).toBe(true);
    expect(isCaptainStandaloneRequest({ displayModeHeader: "browser" })).toBe(
      false,
    );
    expect(isCaptainStandaloneRequest({})).toBe(false);
  });

  it("recognizes only installed standalone display-mode client hints", () => {
    expect(isCaptainStandaloneDisplayModeHeader("standalone")).toBe(true);
    expect(isCaptainStandaloneDisplayModeHeader("fullscreen")).toBe(false);
    expect(isCaptainStandaloneDisplayModeHeader("minimal-ui")).toBe(false);
    expect(isCaptainStandaloneDisplayModeHeader("browser")).toBe(false);
  });

  it("appends source=pwa onto public paths", () => {
    expect(withCaptainPwaSourcePath("/")).toBe("/?source=pwa");
    expect(withCaptainPwaSourcePath("/welcome")).toBe("/welcome?source=pwa");
    expect(withCaptainPwaSourcePath("/help?q=ai")).toBe(
      "/help?q=ai&source=pwa",
    );
  });

  it("always signs out to product login; PWA adds source=pwa", () => {
    expect(buildCaptainSignOutCallbackUrl(false)).toBe("/login");
    expect(buildCaptainSignOutCallbackUrl(true)).toBe("/login?source=pwa");
    expect(buildCaptainPwaLoginHref("/help?q=ai")).toBe(
      "/login?source=pwa&callbackUrl=%2Fhelp%3Fq%3Dai",
    );
  });

  it("allows a /login or /sign-up switch-account path and rejects other redirects", () => {
    const inviteLogin =
      "/login?email=max%40beispiel-steine.de&callbackUrl=%2Finvite%3Ftoken%3Dabc";
    const inviteSignUp =
      "/sign-up?email=max%40beispiel-steine.de&inviteToken=abc";
    expect(resolveSignOutCallbackUrl(undefined, false)).toBe("/login");
    expect(resolveSignOutCallbackUrl(inviteLogin, false)).toBe(inviteLogin);
    expect(resolveSignOutCallbackUrl(inviteLogin, true)).toBe(
      `${inviteLogin}&source=pwa`,
    );
    expect(resolveSignOutCallbackUrl(inviteSignUp, false)).toBe(inviteSignUp);
    expect(resolveSignOutCallbackUrl("/invite?token=abc", false)).toBe(
      "/invite?token=abc",
    );
    expect(resolveSignOutCallbackUrl("/bridge", false)).toBe("/login");
    expect(resolveSignOutCallbackUrl("//evil.test/login", false)).toBe(
      "/login",
    );
  });

  it("keeps auth brand on login in the PWA and on /welcome in the browser", () => {
    expect(captainAuthBrandHomeHref(true)).toBe("/login?source=pwa");
    expect(captainAuthBrandHomeHref(false)).toBe("/welcome");
    expect(captainAuthPublicNavHref(true, "/plans")).toBe("/login?source=pwa");
    expect(captainAuthPublicNavHref(false, "/plans")).toBe("/plans");
  });

  it("SSR conversion brand stays on login unless the server passed a browser home", () => {
    expect(
      resolveAuthConversionBrandHref({
        standalone: false,
        siteHomeHref: undefined,
      }),
    ).toBe("/login");
    expect(
      resolveAuthConversionBrandHref({
        standalone: false,
        siteHomeHref: "https://www.example.com/",
      }),
    ).toBe("https://www.example.com/");
    expect(
      resolveAuthConversionBrandHref({
        standalone: true,
        siteHomeHref: "https://www.example.com/",
      }),
    ).toBe("/login?source=pwa");
  });

  it("maps signed-out marketing paths to login inside the PWA", () => {
    expect(signedOutPathForStandalonePwa("/")).toBe("/login?source=pwa");
    expect(signedOutPathForStandalonePwa("/welcome")).toBe("/login?source=pwa");
    expect(signedOutPathForStandalonePwa("/plans")).toBe("/login?source=pwa");
    expect(signedOutPathForStandalonePwa("/help")).toBe("/login?source=pwa");
    expect(signedOutPathForStandalonePwa("/login")).toBeNull();
    expect(signedOutPathForStandalonePwa("/bridge")).toBeNull();
  });

  it("builds host-only display cookies (never parent-domain)", () => {
    expect(buildPwaDisplaySetCookie({ standalone: true, secure: true })).toBe(
      `${CAPTAIN_PWA_DISPLAY_COOKIE}=${CAPTAIN_PWA_DISPLAY_VALUE}; path=/; samesite=lax; secure`,
    );
    expect(buildPwaDisplaySetCookie({ standalone: false })).toBe(
      `${CAPTAIN_PWA_DISPLAY_COOKIE}=; path=/; max-age=0; samesite=lax`,
    );
    expect(buildPwaDisplaySetCookie({ standalone: true })).not.toContain(
      "domain=",
    );
  });

  it("bootstrap script only clears leftover cookies in a browser tab", () => {
    expect(CAPTAIN_PWA_DISPLAY_BOOTSTRAP_SCRIPT).toContain(
      CAPTAIN_PWA_DISPLAY_COOKIE,
    );
    expect(CAPTAIN_PWA_DISPLAY_BOOTSTRAP_SCRIPT).toContain(
      "display-mode: standalone",
    );
    expect(CAPTAIN_PWA_DISPLAY_BOOTSTRAP_SCRIPT).toContain(
      "navigator.standalone",
    );
    expect(CAPTAIN_PWA_DISPLAY_BOOTSTRAP_SCRIPT).toContain("max-age=0");
    expect(CAPTAIN_PWA_DISPLAY_BOOTSTRAP_SCRIPT).not.toContain(
      "display-mode: fullscreen",
    );
    expect(CAPTAIN_PWA_DISPLAY_BOOTSTRAP_SCRIPT).not.toContain(
      "location.reload",
    );
    expect(CAPTAIN_PWA_DISPLAY_BOOTSTRAP_SCRIPT).toContain(
      "data-captain-ios-home-overlay",
    );
    expect(CAPTAIN_PWA_DISPLAY_BOOTSTRAP_SCRIPT).toContain("iPhone|iPod");
  });
});
