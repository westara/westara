import { beforeEach, describe, expect, it, vi } from "vitest";

const getSession = vi.hoisted(() => vi.fn());
const getCutover = vi.hoisted(() => vi.fn());
const redirectToMarketingSite = vi.hoisted(() => vi.fn());
const redirectPwa = vi.hoisted(() => vi.fn(async () => {}));
const redirect = vi.hoisted(() =>
  vi.fn((to: string) => {
    throw new Error(`REDIRECT:${to}`);
  }),
);

vi.mock("next/navigation", () => ({ redirect }));
vi.mock("@/lib/auth/session", () => ({ getSession }));
vi.mock("@/lib/deployment/marketing-site", () => ({
  getMarketingCutoverRedirectUrl: getCutover,
  redirectToMarketingSite,
}));
vi.mock("@/lib/deployment/pwa-standalone", () => ({
  redirectStandalonePwaSignedOutToLogin: redirectPwa,
}));

import HomePage from "@/app/page";

describe("app root page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCutover.mockResolvedValue("https://www.westara.io/");
  });

  it("sends signed-out visitors to /login even when the marketing cutover is configured", async () => {
    getSession.mockResolvedValue(null);
    await expect(HomePage({})).rejects.toThrow("REDIRECT:/login");
    expect(redirectToMarketingSite).not.toHaveBeenCalled();
  });

  it("sends signed-in members to /bridge", async () => {
    getSession.mockResolvedValue({ user: { id: "u1" } });
    await expect(HomePage({})).rejects.toThrow("REDIRECT:/bridge");
    expect(redirectToMarketingSite).not.toHaveBeenCalled();
  });
});
