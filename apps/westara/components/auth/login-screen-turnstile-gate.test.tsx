/**
 * @vitest-environment happy-dom
 *
 * #309 S3-1: magic-link preflight 503 must show configuration copy and must
 * not call email sign-in.
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const signInWithEmail = vi.hoisted(() => vi.fn());
const turnstileApi = vi.hoisted(() => ({
  enabled: true,
  ready: true,
  fieldKey: 1,
  mode: "interaction-only" as const,
  getToken: () => "tok_test",
  reset: vi.fn(),
  setToken: () => undefined,
  setExecute: () => undefined,
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
  }) => createElement("a", { href, ...rest }, children),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: vi.fn(),
    push: vi.fn(),
  }),
  useSearchParams: () => ({
    get: (key: string) => {
      if (key === "magic") return "1";
      if (key === "email") return "ada@example.com";
      return null;
    },
    toString: () => "magic=1&email=ada%40example.com",
  }),
}));

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: () => {
    const t = (key: string) => key;
    t.has = () => false;
    return t;
  },
}));

vi.mock("@/components/auth/auth-site-chrome", () => ({
  AuthMarketingPageShell: ({ children }: { children: React.ReactNode }) =>
    createElement("div", { "data-testid": "shell" }, children),
}));

vi.mock("@/components/auth/auth-conversion-product-panel", () => ({
  AuthConversionProductPanel: () => null,
}));

vi.mock("@/components/auth/auth-conversion-form-header", () => ({
  AuthConversionFormHeader: () => null,
}));

vi.mock("@/components/auth/auth-invite-only-callout", () => ({
  AuthInviteOnlyCallout: () => null,
}));

vi.mock("@/components/auth/oauth-buttons", () => ({
  OauthButtons: () => null,
}));

vi.mock("@/components/legal/contract-action-links", () => ({
  ContractActionInlineLinks: () => null,
}));

vi.mock("@/components/auth/auth-legal-link", () => ({
  AuthLegalLink: ({ children }: { children: React.ReactNode }) =>
    createElement("span", null, children),
}));

vi.mock("@/components/auth/auth-flow-shell", () => ({
  AuthAlert: ({ children }: { children: React.ReactNode }) =>
    createElement("div", null, children),
}));

vi.mock("@/components/auth/turnstile-field", () => ({
  useTurnstile: () => turnstileApi,
  TurnstileField: () => null,
}));

vi.mock("@/hooks/use-deployment", () => ({
  useDeployment: () => ({ turnstileEnforced: true }),
}));

vi.mock("@/hooks/use-marketing-legal-hrefs", () => ({
  useMarketingLegalHrefs: () => ({
    privacyHref: "/privacy",
    imprintHref: "/imprint",
    termsHref: "/terms",
  }),
}));

vi.mock("@/lib/analytics/auth-conversion-funnel-client", () => ({
  trackAuthConversionEvent: () => undefined,
}));

vi.mock("@/lib/auth/auth-credentials-signin-client", () => ({
  warmCredentialsCsrf: () => undefined,
  signInWithCredentials: vi.fn(),
  navigateAfterCredentialsSignIn: vi.fn(),
}));

vi.mock("@/lib/auth/auth-email-signin-client", () => ({
  signInWithEmail: (...args: unknown[]) => signInWithEmail(...args),
}));

const CONFIG_COPY = "Something went wrong on our end. Please try again later.";
const TURNSTILE_FAILED =
  "Verification failed. Please complete the check again.";

vi.mock("@/hooks/use-auth-copy", () => ({
  useAuthCopy: () => ({
    authError: (code: string) =>
      code === "Configuration" ? CONFIG_COPY : `error:${code}`,
    errors: {
      turnstileFailed: TURNSTILE_FAILED,
      turnstileRequired: "Complete the check",
      emailSignin: "Email sign-in failed",
      couldNotCreateAccount: "Could not create",
      emailNotVerifiedCta: "Verify",
    },
    form: {
      email: "Email",
      emailPlaceholder: "you@example.com",
      password: "Password",
      passwordPlaceholder: "Password",
      showPassword: "Show",
      hidePassword: "Hide",
      displayName: "Name",
      namePlaceholder: "Name",
      passwordMinPlaceholder: "Min 10",
      passwordReqsAria: "Reqs",
      passwordReqs: [],
    },
    login: {
      views: { signin: "Sign in", magic: "Magic", register: "Register" },
      cardSubtitles: { signin: "", magic: "", register: "" },
      magicIntro: "We email you a link.",
      sendMagicLink: "Send link",
      sending: "Sending…",
      resendSignInLink: "Resend",
      resendSignInLinkIn: (s: number) => `Resend in ${s}`,
      forgotSent: (mask: string) => `Sent to ${mask}`,
      forgotSentGeneric: "Sent",
      forgotSpamHint: "Check spam",
      usePasswordInstead: "Use password",
      createAccount: "Create",
      creatingAccount: "Creating",
      alreadyHaveAccount: "Have account",
      newHere: "New here?",
      banners: { verified: "Verified", registered: "Registered" },
    },
    loginPage: {
      headline: "Welcome",
      subtitle: "Sign in",
      trustWhisper: "",
    },
    oauth: {},
    site: {
      footerPrivacy: "Privacy",
      footerImprint: "Imprint",
      footerTerms: "Terms",
    },
    magicLinkSchema: z.object({ email: z.email() }),
    signInSchema: z.object({
      email: z.email(),
      password: z.string().min(1),
    }),
    registerSchema: z.object({
      email: z.email(),
      password: z.string().min(10),
      displayName: z.string().optional(),
    }),
  }),
}));

import { LoginScreen } from "@/components/auth/login-screen";

describe("LoginScreen magic-link Turnstile gate", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    signInWithEmail.mockReset();
    turnstileApi.reset.mockReset();
    turnstileApi.enabled = true;
    turnstileApi.getToken = () => "tok_test";
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.unstubAllGlobals();
  });

  it("503 preflight shows configuration copy and does not email-sign-in", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/auth/turnstile")) {
        return new Response(JSON.stringify({ ok: false }), { status: 503 });
      }
      throw new Error(`unexpected fetch ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    await act(async () => {
      root.render(createElement(LoginScreen));
    });

    const email = container.querySelector(
      "#magic-email",
    ) as HTMLInputElement | null;
    if (!email) throw new Error("expected magic email field");
    expect(email.value).toBe("ada@example.com");

    const form = container.querySelector("form");
    if (!form) throw new Error("expected magic form");
    await act(async () => {
      form.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchMock).toHaveBeenCalled();
    expect(signInWithEmail).not.toHaveBeenCalled();
    expect(turnstileApi.reset).toHaveBeenCalled();
    expect(container.textContent).toContain(CONFIG_COPY);
    expect(container.textContent).not.toContain(TURNSTILE_FAILED);
  });
});
