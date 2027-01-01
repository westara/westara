/**
 * @vitest-environment happy-dom
 *
 * Covers:
 * - #309 S3-1: magic-link preflight 503 shows configuration copy and must not
 *   call email sign-in.
 * - WS1 (R2): SaaS `/login` opens passwordless-first (email link + OAuth +
 *   quiet password toggle), remembers a deliberate switch to password in
 *   localStorage on that browser only, falls back cleanly when storage is
 *   unavailable, stays password-first on self-hosted or email-unavailable
 *   installs, and performs zero pre-submit email lookup / enumeration.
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
const runtimeState = vi.hoisted(() => ({
  mode: "saas" as "saas" | "sovereign",
  emailDeliveryConfigured: true as boolean | undefined,
  googleLoginEnabled: true,
  appleLoginEnabled: false,
  passkeysEnabled: true,
  turnstileEnforced: true,
  calmOnboardingEnabled: false,
}));
const device = vi.hoisted(() => ({ passkeys: false }));
const signInWithPasskey = vi.hoisted(() => vi.fn());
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
  OauthButtons: ({
    googleEnabled,
    appleEnabled,
  }: {
    googleEnabled?: boolean;
    appleEnabled?: boolean;
  }) =>
    googleEnabled || appleEnabled
      ? createElement(
          "div",
          { "data-testid": "oauth-buttons" },
          googleEnabled
            ? createElement("button", { type: "button" }, "Google")
            : null,
          appleEnabled
            ? createElement("button", { type: "button" }, "Apple")
            : null,
        )
      : null,
}));

vi.mock("@/components/auth/turnstile-field", () => ({
  useTurnstile: () => turnstileApi,
  TurnstileField: () => null,
}));

vi.mock("@/hooks/use-passkeys-supported", () => ({
  usePasskeysSupported: () => device.passkeys,
}));

vi.mock("@/lib/auth/passkey-client", () => ({
  cancelPasskeyPrompt: () => undefined,
  passkeyAutofillSupported: async () => true,
  signInWithPasskey,
}));

vi.mock("@/hooks/use-deployment", () => ({
  useDeployment: () => runtimeState,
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
      headerCta: "Start free",
      footerPrivacy: "Privacy",
      footerImprint: "Imprint",
      footerTerms: "Terms",
    },
    magicLinkSchema: z.object({ email: z.email() }),
    signInSchema: z.object({
      email: z.email(),
      password: z.string().min(1),
    }),
  }),
}));

import { LoginScreen } from "@/components/auth/login-screen";
import { signInWithCredentials } from "@/lib/auth/auth-credentials-signin-client";
import { clearPasswordLoginPreference } from "@/lib/auth/login-view-preference-client";

function resetRuntime() {
  runtimeState.mode = "saas";
  runtimeState.emailDeliveryConfigured = true;
  runtimeState.googleLoginEnabled = true;
  runtimeState.appleLoginEnabled = false;
  runtimeState.passkeysEnabled = true;
  runtimeState.turnstileEnforced = true;
  runtimeState.calmOnboardingEnabled = false;
  device.passkeys = false;
}

describe("LoginScreen magic-link Turnstile gate", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    resetRuntime();
    clearPasswordLoginPreference();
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

describe("LoginScreen code field (Ops switch calm sign-up)", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    resetRuntime();
    clearPasswordLoginPreference();
    page.query = "email=ada%40example.com";
    signInWithEmail.mockReset().mockResolvedValue({ ok: true });
    turnstileApi.enabled = false;
    container = document.body.appendChild(document.createElement("div"));
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  async function sendLink() {
    await act(async () => root.render(createElement(LoginScreen)));
    await act(async () => {
      container
        .querySelector("form")
        ?.dispatchEvent(
          new Event("submit", { bubbles: true, cancelable: true }),
        );
    });
    await vi.waitFor(() =>
      expect(container.querySelector("#auth-email-code")).not.toBeNull(),
    );
  }

  it("off: the inbox step replaces the form, as before", async () => {
    await sendLink();
    expect(container.querySelector("#magic-email")).toBeNull();
  });

  it("on: the code opens on the same card, under the address", async () => {
    runtimeState.calmOnboardingEnabled = true;
    await sendLink();
    expect(
      container.querySelector<HTMLInputElement>("#magic-email")?.value,
    ).toBe("ada@example.com");
    expect(signInWithEmail).toHaveBeenCalledTimes(1);
  });

  it("on: the passkey button makes room while the code is on its way", async () => {
    runtimeState.calmOnboardingEnabled = true;
    device.passkeys = true;
    signInWithPasskey.mockReset().mockResolvedValue({ kind: "cancelled" });
    await act(async () => root.render(createElement(LoginScreen)));
    const passkey = () =>
      [...container.querySelectorAll("button")].some((button) =>
        button.textContent?.includes("passkey"),
      );
    expect(passkey()).toBe(true);
    await sendLink();
    expect(passkey()).toBe(false);
    // The other way in stays in reach.
    expect(
      container.querySelector('[data-testid="login-use-password"]'),
    ).not.toBeNull();
  });
});

/** The code NextAuth answers with when a link was refused without a word. */
const SILENT = "OAUTH_REGISTRATION_CLOSED";

describe("LoginScreen passwordless default and preference (WS1)", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    resetRuntime();
    clearPasswordLoginPreference();
    page.query = "";
    signInWithEmail.mockReset();
    signInWithEmail.mockResolvedValue({ ok: true });
    turnstileApi.enabled = false;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    clearPasswordLoginPreference();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function renderLogin(props: Parameters<typeof LoginScreen>[0] = {}) {
    await act(async () => {
      root.render(createElement(LoginScreen, props));
    });
  }

  async function typeInto(selector: string, value: string) {
    const input = container.querySelector<HTMLInputElement>(selector);
    if (!input) throw new Error(`expected field ${selector}`);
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

  it("opens passwordless-first on fresh SaaS with OAuth, email link, password toggle, and zero pre-submit fetches", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await renderLogin({ showSignUpLink: true });

    expect(container.querySelector("#magic-email")).not.toBeNull();
    expect(container.querySelector("#signin-password")).toBeNull();
    expect(
      container.querySelector('[data-testid="oauth-buttons"]'),
    ).not.toBeNull();
    expect(
      container.querySelector('[data-testid="login-use-password"]'),
    ).not.toBeNull();
    expect(container.textContent).toContain("New here?");
    // No server lookup by email before submit (no account enumeration).
    await typeInto("#magic-email", "known@example.com");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  async function reload() {
    await act(async () => {
      root.unmount();
      root = createRoot(container);
    });
    await renderLogin({ showSignUpLink: true });
  }

  async function submitPassword() {
    await typeInto("#signin-email", "ada@example.com");
    await typeInto("#signin-password", "correct horse battery");
    await act(async () => {
      container
        .querySelector("form")
        ?.dispatchEvent(
          new Event("submit", { bubbles: true, cancelable: true }),
        );
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }

  it("does not make the password form the first screen after a look or a failed try", async () => {
    vi.mocked(signInWithCredentials).mockResolvedValue({
      ok: false,
      errorCode: "CredentialsSignin",
      csrfRetried: false,
    });
    await renderLogin({ showSignUpLink: true });
    await press("usePassword");
    await submitPassword();
    expect(signInWithCredentials).toHaveBeenCalled();

    await reload();
    expect(container.querySelector("#magic-email")).not.toBeNull();
    expect(container.querySelector("#signin-password")).toBeNull();
  });

  it("remembers a successful password sign-in in localStorage across reload", async () => {
    vi.mocked(signInWithCredentials).mockResolvedValue({
      ok: true,
      csrfRetried: false,
    });
    await renderLogin({ showSignUpLink: true });
    await press("usePassword");
    await submitPassword();
    expect(window.localStorage.getItem("westara.login-prefer-password")).toBe(
      "1",
    );

    await reload();
    expect(container.querySelector("#signin-email")).not.toBeNull();
    expect(container.querySelector("#signin-password")).not.toBeNull();

    // Switching back via linkInstead clears the remembered password preference.
    await typeInto("#signin-email", "ada@example.com");
    await press("linkInstead");
    expect(
      window.localStorage.getItem("westara.login-prefer-password"),
    ).toBeNull();

    await act(async () => {
      root.unmount();
      root = createRoot(container);
    });
    await renderLogin({ showSignUpLink: true });
    expect(container.querySelector("#magic-email")).not.toBeNull();
    expect(container.querySelector("#signin-password")).toBeNull();
  });

  it("falls back to email-link view when localStorage is unavailable", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError: storage blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("SecurityError: storage blocked");
    });

    await renderLogin();
    expect(container.querySelector("#magic-email")).not.toBeNull();
    expect(container.querySelector("#signin-password")).toBeNull();

    // Switching to password still works in-session without crashing.
    await press("usePassword");
    expect(container.querySelector("#signin-password")).not.toBeNull();
  });

  it("keeps ?magic=1, ?sent=1, ?verify=1 and expired-link flows on link view even when password is remembered", async () => {
    window.localStorage.setItem("westara.login-prefer-password", "1");

    for (const q of ["magic=1", "error=Verification"]) {
      page.query = q;
      await act(async () => {
        root.unmount();
        root = createRoot(container);
      });
      await renderLogin();
      expect(container.querySelector("#magic-email"), q).not.toBeNull();
      expect(container.querySelector("#signin-password"), q).toBeNull();
    }

    for (const q of [
      "sent=1&email=ada%40example.com",
      "verify=1&email=ada%40example.com",
    ]) {
      page.query = q;
      await act(async () => {
        root.unmount();
        root = createRoot(container);
      });
      await renderLogin();
      expect(container.textContent, q).toContain("ada@example.com");
      expect(container.querySelector("#signin-password"), q).toBeNull();
    }
  });

  it("stays password-first on self-hosted (sovereign) installs and when SaaS email is unavailable", async () => {
    await renderLogin({ sovereignAdminAccounts: true });
    expect(container.querySelector("#signin-email")).not.toBeNull();
    expect(container.querySelector("#signin-password")).not.toBeNull();
    expect(container.querySelector("#magic-email")).toBeNull();

    // Sovereign mode without admin accounts flag still defaults to password-first.
    runtimeState.mode = "sovereign";
    runtimeState.emailDeliveryConfigured = true;
    await act(async () => {
      root.unmount();
      root = createRoot(container);
    });
    await renderLogin({ sovereignAdminAccounts: false });
    expect(container.querySelector("#signin-email")).not.toBeNull();
    expect(container.querySelector("#signin-password")).not.toBeNull();
    expect(container.querySelector("#magic-email")).toBeNull();

    // SaaS mode with email delivery unavailable falls back to password-first.
    runtimeState.mode = "saas";
    runtimeState.emailDeliveryConfigured = false;
    await act(async () => {
      root.unmount();
      root = createRoot(container);
    });
    await renderLogin({ sovereignAdminAccounts: false });
    expect(container.querySelector("#signin-email")).not.toBeNull();
    expect(container.querySelector("#signin-password")).not.toBeNull();
    expect(container.querySelector("#magic-email")).toBeNull();
  });

  it("sends link from the default view and shows identical inbox for known and unknown emails", async () => {
    await renderLogin();
    await typeInto("#magic-email", "Ada@Example.com");
    await press("sendLink");
    expect(signInWithEmail).toHaveBeenCalledTimes(1);
    expect(signInWithEmail.mock.calls[0]?.[0]).toMatchObject({
      email: "ada@example.com",
    });
    expect(container.textContent).toContain("ada@example.com");
    expect(container.querySelector('[role="alert"]')).toBeNull();

    // Unknown address (SILENT refusal) produces the exact same inbox with no error.
    await act(async () => {
      root.unmount();
      root = createRoot(container);
    });
    signInWithEmail.mockReset();
    signInWithEmail.mockResolvedValue({ ok: false, errorCode: SILENT });
    await renderLogin();
    await typeInto("#magic-email", "nobody@example.com");
    await press("sendLink");
    expect(container.textContent).toContain("nobody@example.com");
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it("supports linkInstead and forgot password after switching to password view", async () => {
    await renderLogin();
    await press("usePassword");

    // Nothing typed yet: opens the form that asks, without calling it wrong.
    await press("linkInstead");
    expect(signInWithEmail).not.toHaveBeenCalled();
    expect(container.querySelector("#magic-email")).not.toBeNull();
    expect(container.querySelector('[aria-invalid="true"]')).toBeNull();
    await press("usePassword");

    // Forgot password sends right away with forgotPassword=1 callback.
    await typeInto("#signin-email", "ada@example.com");
    await press("Forgot?");
    expect(signInWithEmail).toHaveBeenCalledTimes(1);
    expect(signInWithEmail.mock.calls[0]?.[0].callbackUrl).toContain(
      "forgotPassword=1",
    );
    expect(container.textContent).toContain("setPassword");
  });
});

describe("LoginScreen passkeys and the Ops switch", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    resetRuntime();
    clearPasswordLoginPreference();
    page.query = "";
    device.passkeys = true;
    signInWithPasskey.mockReset().mockResolvedValue({ kind: "cancelled" });
    container = document.body.appendChild(document.createElement("div"));
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const button = () => container.querySelector('[data-testid="login-passkey"]');
  const browserList = () =>
    container.querySelector('input[autocomplete="email webauthn"]');

  it("offers the button and the browser's list while they are on", async () => {
    await act(async () => root.render(createElement(LoginScreen)));
    expect(button()).not.toBeNull();
    expect(browserList()).not.toBeNull();
    expect(signInWithPasskey).toHaveBeenCalled();
  });

  it.each([
    // The server refused it: unknown, removed or too late.
    ["INVALID_PASSKEY", "passkeyFailed"],
    // Nobody could check it: an outage, or passkeys were just switched off.
    ["FAILED", "passkeyUnchecked"],
    ["PASSKEY_UNAVAILABLE", "passkeyUnchecked"],
    ["RATE_LIMITED", "error:RATE_LIMITED"],
  ])("says what is wrong with the passkey after %s", async (code, words) => {
    await act(async () => root.render(createElement(LoginScreen)));
    signInWithPasskey.mockResolvedValue({ kind: "failed", code });
    await act(async () => (button() as HTMLButtonElement).click());
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(words);
  });

  it("shows neither and asks for nothing while they are off", async () => {
    runtimeState.passkeysEnabled = false;
    await act(async () => root.render(createElement(LoginScreen)));
    expect(container.querySelector("#magic-email")).not.toBeNull();
    expect(button()).toBeNull();
    expect(browserList()).toBeNull();
    expect(signInWithPasskey).not.toHaveBeenCalled();
  });
});
