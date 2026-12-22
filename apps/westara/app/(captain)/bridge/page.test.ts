import { beforeEach, describe, expect, it, vi } from "vitest";

const { redirect, getSession, getCaptainFocus, cookieJar } = vi.hoisted(() => {
  const redirect = vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  });
  return {
    redirect,
    getSession: vi.fn(),
    getCaptainFocus: vi.fn(),
    cookieJar: new Map<string, string>(),
  };
});

vi.mock("next/navigation", () => ({ redirect }));
vi.mock("next/headers", () => ({
  cookies: () =>
    Promise.resolve({
      get: (name: string) =>
        cookieJar.has(name) ? { value: cookieJar.get(name) } : undefined,
    }),
}));
vi.mock("@/lib/auth/session", () => ({ getSession: () => getSession() }));
vi.mock("@/lib/captain/profile/user-settings", () => ({
  getCaptainFocus: (id: string) => getCaptainFocus(id),
}));

import BridgePage from "./page";

function open(params: Record<string, string> = {}) {
  return BridgePage({ searchParams: Promise.resolve(params) });
}

beforeEach(() => {
  redirect.mockClear();
  cookieJar.clear();
  getSession.mockResolvedValue({ user: { id: "user-1" } });
  getCaptainFocus.mockResolvedValue("unified");
});

describe("/bridge opens an Übersicht dashboard", () => {
  it("first visit with both dashboards: Vermögen", async () => {
    await expect(open()).rejects.toThrow("NEXT_REDIRECT:/bridge/wealth");
  });

  it("the last dashboard used on this device", async () => {
    cookieJar.set("captain_bridge_last", "household");
    await expect(open()).rejects.toThrow("NEXT_REDIRECT:/bridge/household");
  });

  it("a pinned start page wins over the last one", async () => {
    cookieJar.set("captain_bridge_last", "household");
    cookieJar.set("captain_bridge_home", "wealth");
    await expect(open()).rejects.toThrow("NEXT_REDIRECT:/bridge/wealth");
  });

  it("a focus with one home ignores the device cookies", async () => {
    cookieJar.set("captain_bridge_home", "wealth");
    getCaptainFocus.mockResolvedValue("household");
    await expect(open()).rejects.toThrow("NEXT_REDIRECT:/bridge/household");
    cookieJar.set("captain_bridge_home", "household");
    getCaptainFocus.mockResolvedValue("portfolio");
    await expect(open()).rejects.toThrow("NEXT_REDIRECT:/bridge/wealth");
  });

  it("keeps the query (person filter, setup)", async () => {
    await expect(open({ person: "me", setup: "1" })).rejects.toThrow(
      "NEXT_REDIRECT:/bridge/wealth?person=me&setup=1",
    );
  });

  it("signed out: nothing (the proxy sends to login)", async () => {
    getSession.mockResolvedValue(null);
    await expect(open()).resolves.toBeNull();
    expect(redirect).not.toHaveBeenCalled();
  });
});
