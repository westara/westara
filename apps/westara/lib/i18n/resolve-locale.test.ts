import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  headersMap: new Map<string, string>(),
  cookieLocale: null as string | null,
  sessionUserId: "user-1" as string | null,
  storedLocale: "fr" as string | null,
  getSessionCalls: 0,
  getUserLocaleCalls: 0,
}));

vi.mock("server-only", () => ({}));

vi.mock("react", async () => {
  const actual = await vi.importActual<typeof import("react")>("react");
  // Bypass React.cache per-request memo across test cases in the same file.
  return {
    ...actual,
    cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
  };
});

vi.mock("next/headers", () => ({
  headers: async () => ({
    get: (name: string) => state.headersMap.get(name.toLowerCase()) ?? null,
  }),
}));

vi.mock("@/lib/i18n/locale-preference", () => ({
  readAppRequestLocaleFromRequestCookies: async () => state.cookieLocale,
}));

vi.mock("@/lib/auth/session", () => ({
  getSession: async () => {
    state.getSessionCalls += 1;
    return state.sessionUserId ? { user: { id: state.sessionUserId } } : null;
  },
}));

vi.mock("@/lib/captain/profile/user-settings", () => ({
  getUserLocale: async () => {
    state.getUserLocaleCalls += 1;
    return state.storedLocale ?? "en";
  },
}));

import { CAPTAIN_LOCALE_REQUEST_HEADER } from "@captain/marketing-shared";

import { resolveRequestAppLocale } from "@/lib/i18n/resolve-locale";

describe("resolveRequestAppLocale short-circuiting", () => {
  beforeEach(() => {
    state.headersMap.clear();
    state.cookieLocale = null;
    state.sessionUserId = "user-1";
    state.storedLocale = "fr";
    state.getSessionCalls = 0;
    state.getUserLocaleCalls = 0;
  });

  it("skips session and DB locale queries when handoff header resolves", async () => {
    state.headersMap.set(CAPTAIN_LOCALE_REQUEST_HEADER.toLowerCase(), "de");
    expect(await resolveRequestAppLocale()).toBe("de");
    expect(state.getSessionCalls).toBe(0);
    expect(state.getUserLocaleCalls).toBe(0);
  });

  it("skips session and DB locale queries when cookie resolves", async () => {
    state.cookieLocale = "es";
    expect(await resolveRequestAppLocale()).toBe("es");
    expect(state.getSessionCalls).toBe(0);
    expect(state.getUserLocaleCalls).toBe(0);
  });

  it("skips session and DB locale queries when Accept-Language resolves", async () => {
    state.headersMap.set("accept-language", "de-DE,de;q=0.9,en;q=0.8");
    expect(await resolveRequestAppLocale()).toBe("de");
    expect(state.getSessionCalls).toBe(0);
    expect(state.getUserLocaleCalls).toBe(0);
  });

  it("falls back to session and stored user locale only when headers and cookie have no match", async () => {
    state.headersMap.set("accept-language", "ja-JP,ja;q=0.9");
    expect(await resolveRequestAppLocale()).toBe("fr");
    expect(state.getSessionCalls).toBe(1);
    expect(state.getUserLocaleCalls).toBe(1);
  });
});
