import { beforeEach, describe, expect, it, vi } from "vitest";

import { STALE_CAPTAIN_SESSION_PATH } from "@/lib/auth/captain-session-shared";

const {
  redirect,
  getSession,
  getCaptainFocus,
  loadBridgeMorningSnapshot,
  translator,
} = vi.hoisted(() => {
  const redirect = vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  });
  const getSession = vi.fn();
  const getCaptainFocus = vi.fn();
  const loadBridgeMorningSnapshot = vi.fn();
  const translator = Object.assign((key: string) => key, {
    has: () => false,
  });
  return {
    redirect,
    getSession,
    getCaptainFocus,
    loadBridgeMorningSnapshot,
    translator,
  };
});

vi.mock("next/navigation", () => ({ redirect }));

vi.mock("@/lib/auth/session", () => ({
  getSession: () => getSession(),
}));

vi.mock("@/lib/captain/profile/user-settings", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getCaptainFocus: () => getCaptainFocus(),
}));

vi.mock("@/lib/captain/bridge/bridge-morning-snapshot", () => ({
  loadBridgeMorningSnapshot: (...args: unknown[]) =>
    loadBridgeMorningSnapshot(...args),
}));

vi.mock("@/lib/captain/core/family-wealth-copy-server", () => ({
  getFamilyWealthCopy: () => Promise.resolve({}),
}));

vi.mock("@/lib/captain/accounts/accounts-settings-query", () => ({
  getAccountsSettings: () => Promise.resolve([]),
}));

vi.mock("@/lib/captain/budget/portemonnaie-enabled", () => ({
  isPortemonnaieEnabledForUser: () => Promise.resolve(false),
}));

vi.mock("next-intl/server", () => ({
  getTranslations: () => Promise.resolve(translator),
}));

import BridgePage from "./page";

// The shared model's missing-profile handling, read through a dashboard
// (Übersicht itself only redirects since 2026-12-21).

beforeEach(() => {
  redirect.mockClear();
  getSession.mockReset();
  loadBridgeMorningSnapshot.mockReset();
  getSession.mockResolvedValue({ user: { id: "user-1" } });
  getCaptainFocus.mockReset();
  getCaptainFocus.mockResolvedValue("unified");
});

function loadPage(params: { person?: string } = {}) {
  return BridgePage({ searchParams: Promise.resolve(params) });
}

describe("Vermögen dashboard follows the app focus (2026-12-27)", () => {
  it("sends household focus to Haushalt, person kept, nothing loaded", async () => {
    getCaptainFocus.mockResolvedValue("household");
    await expect(loadPage({ person: "me" })).rejects.toThrow(
      "NEXT_REDIRECT:/bridge/household?person=me",
    );
    expect(loadBridgeMorningSnapshot).not.toHaveBeenCalled();
  });

  it.each(["unified", "portfolio"])("stays open in %s focus", async (focus) => {
    getCaptainFocus.mockResolvedValue(focus);
    loadBridgeMorningSnapshot.mockRejectedValue(new Error("db down"));
    await expect(loadPage()).rejects.toThrow("db down");
    expect(redirect).not.toHaveBeenCalled();
  });
});

describe("Vermögen dashboard missing profile", () => {
  it("redirects a missing users row to the stale-session route", async () => {
    loadBridgeMorningSnapshot.mockRejectedValue(new Error("PROFILE_NOT_FOUND"));
    await expect(loadPage()).rejects.toThrow(
      `NEXT_REDIRECT:${STALE_CAPTAIN_SESSION_PATH}`,
    );
    expect(redirect).toHaveBeenCalledWith(STALE_CAPTAIN_SESSION_PATH);
  });

  it("does not redirect other morning failures", async () => {
    loadBridgeMorningSnapshot.mockRejectedValue(new Error("db down"));
    await expect(loadPage()).rejects.toThrow("db down");
    expect(redirect).not.toHaveBeenCalled();
  });

  it("does not leave the un-awaited branches unhandled", async () => {
    const unhandled: string[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason instanceof Error ? reason.message : String(reason));
    };
    process.on("unhandledRejection", onUnhandled);
    try {
      loadBridgeMorningSnapshot.mockRejectedValue(
        new Error("PROFILE_NOT_FOUND"),
      );
      await expect(loadPage()).rejects.toThrow(
        `NEXT_REDIRECT:${STALE_CAPTAIN_SESSION_PATH}`,
      );
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });
});

describe("Vermögen dashboard reads (2026-12-22)", () => {
  it("asks the morning read for the hero's settlement reads, not the CFO pack", async () => {
    loadBridgeMorningSnapshot.mockRejectedValue(new Error("db down"));
    await expect(loadPage()).rejects.toThrow("db down");
    expect(loadBridgeMorningSnapshot).toHaveBeenCalledTimes(1);
    const [, , , include] = loadBridgeMorningSnapshot.mock.calls[0] ?? [];
    expect(include).toEqual({ settlement: true, cfoPack: undefined });
  });
});
