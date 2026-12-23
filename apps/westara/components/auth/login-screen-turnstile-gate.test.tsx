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
const page = vi.hoisted(() => ({ query: "" }));
const turnstileApi = vi.hoisted(() => ({
  enabled: true,
  ready: true,
  fieldKey: 1,
  mode: "interaction-only" as const,
  getToken: () => "tok_test",
  waitForToken: async () => "tok_test",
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
  useSearchParams: () => new URLSearchParams(page.query),
}));

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: () => {
    const t = (key: string) => key;
    t.has = () => false;
    t.rich = (key: string) => key;
    return t;
  },
}));

vi.mock("next-auth/react", () => ({
  useSession: () => ({ status: "unauthenticated" }),
}));

vi.mock("@/components/auth/auth-stage", () => ({
  AuthStage: ({ children }: { children: React.ReactNode }) =>
    createElement("div", { "data-testid": "stage" }, children),
  AuthStageHeader: ({
    title,
    sub,
  }: {
    title: React.ReactNode;
    sub?: React.ReactNode;
  }) =>
    createElement(
      "header",
      null,
      createElement("h1", null, title),
      createElement("p", null, sub),
    ),
  AuthStageNote: ({ children }: { children: React.ReactNode }) =>
    createElement("div", { role: "alert" }, children),
  stageEmphasis: {},
}));

vi.mock("@/components/auth/auth-invite-only-callout", () => ({
  AuthInviteOnlyCallout: () => null,
}));

vi.mock("@/components/auth/oauth-buttons", () => ({
  OauthButtons: () => null,
}));

vi.mock("@/components/auth/turnstile-field", () => ({
  useTurnstile: () => turnstileApi,
  TurnstileField: () => null,
}));

vi.mock("@/hooks/use-deployment", () => ({
  useDeployment: () => ({ turnstileEnforced: true }),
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
const TURNSTILE_FAILED = "That didn’t work. Please try again.";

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
      forgotPassword: "Forgot?",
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
    page.query = "magic=1&email=ada%40example.com";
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

/** The code NextAuth answers with when a link was refused without a word. */
const SILENT = "OAUTH_REGISTRATION_CLOSED";

describe("LoginScreen emailed link", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(async () => {
    page.query = "";
    signInWithEmail.mockReset();
    signInWithEmail.mockResolvedValue({ ok: true });
    turnstileApi.enabled = false;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root.render(createElement(LoginScreen));
    });
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  async function type(value: string) {
    const input = container.querySelector<HTMLInputElement>("#signin-email");
    if (!input) throw new Error("expected the email field");
    const set = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set;
    await act(async () => {
      set?.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  async function press(label: string) {
    const button = [...container.querySelectorAll("button")].find(
      (el) => el.textContent?.trim() === label,
    );
    if (!button) throw new Error(`expected a "${label}" button`);
    await act(async () => {
      button.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }

  it("sends to the typed address with one press and shows the inbox", async () => {
    await type("Ada@Example.com");
    await press("linkInstead");
    expect(signInWithEmail).toHaveBeenCalledTimes(1);
    expect(signInWithEmail.mock.calls[0]?.[0]).toMatchObject({
      email: "ada@example.com",
    });
    expect(container.textContent).toContain("ada@example.com");
    expect(container.querySelector("#signin-password")).toBeNull();
  });

  it("forgot password sends right away and returns to a new password", async () => {
    await type("ada@example.com");
    await press("Forgot?");
    expect(signInWithEmail).toHaveBeenCalledTimes(1);
    expect(signInWithEmail.mock.calls[0]?.[0].callbackUrl).toContain(
      "forgotPassword=1",
    );
    expect(container.textContent).toContain("setPassword");
  });

  it("asks for the address first when none was typed", async () => {
    await press("linkInstead");
    expect(signInWithEmail).not.toHaveBeenCalled();
    expect(
      container.querySelector("#signin-email")?.getAttribute("aria-invalid"),
    ).toBe("true");
  });

  // The screen must not tell a stranger which addresses have an account.
  it("shows the same inbox when no mail was sent", async () => {
    signInWithEmail.mockResolvedValue({
      ok: false,
      errorCode: SILENT,
    });
    await type("nobody@example.com");
    await press("linkInstead");
    expect(container.textContent).toContain("nobody@example.com");
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });
});
