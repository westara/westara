/**
 * The sign-in pages arrive in one piece. With a Suspense boundary around the
 * screen React sends the placeholder first: in dark mode that was an empty
 * black page between two brown ones.
 */
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const screenStub = vi.hoisted(() => () => "the screen");

vi.mock("next/navigation", () => ({
  notFound: vi.fn(),
  redirect: vi.fn(),
}));
vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string) => key,
}));
vi.mock("@/lib/auth/session", () => ({ getSession: async () => null }));
vi.mock("@/lib/deployment/mode", () => ({
  isSovereign: () => false,
  isSaaS: () => true,
}));
vi.mock("@/lib/deployment/registration", () => ({
  resolveRegistrationEnabled: async () => true,
}));
vi.mock("@/lib/deployment/auth-chrome-hrefs", () => ({
  getAuthChromeHrefs: async () => ({ privacyHref: "/p", siteHomeHref: "/" }),
}));
vi.mock("@/lib/household/invites", () => ({
  getInvitePreviewByToken: async () => null,
}));
vi.mock("@/lib/billing/config", () => ({ getSaasTrialDays: () => 34 }));
vi.mock("@/components/auth/login-screen", () => ({ LoginScreen: screenStub }));
vi.mock("@/components/auth/sign-up-screen", () => ({
  SignUpScreen: screenStub,
}));
vi.mock("@/components/auth/household-invite-screen", () => ({
  HouseholdInviteScreen: screenStub,
}));
vi.mock("@/components/auth/verify-email-screen", () => ({
  VerifyEmailScreen: screenStub,
}));

const searchParams = Promise.resolve({});
const pages: Record<string, () => Promise<ReactNode>> = {
  "/login": async () =>
    (await import("@/app/(auth)/login/page")).default({ searchParams }),
  "/sign-up": async () =>
    (await import("@/app/(auth)/sign-up/page")).default({ searchParams }),
  "/invite": async () => (await import("@/app/(auth)/invite/page")).default(),
  "/verify-email": async () =>
    (await import("@/app/(auth)/verify-email/page")).default({ searchParams }),
};

describe("sign-in pages", () => {
  it.each(Object.keys(pages))("%s has no placeholder", async (path) => {
    // React marks every Suspense boundary with a `<!--$-->` comment.
    expect(renderToString(await pages[path]())).toBe("the screen");
  });
});
