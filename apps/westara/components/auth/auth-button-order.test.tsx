/**
 * @vitest-environment happy-dom
 *
 * Order and weight of the buttons on `/login` and `/sign-up`: the email form
 * with the one filled button first, then the divider, then Google and the
 * passkey as outline buttons. Everything else is a text link.
 */
import { NextIntlClientProvider } from "next-intl";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const runtime = vi.hoisted(() => ({
  mode: "saas",
  emailDeliveryConfigured: true,
  googleLoginEnabled: true,
  appleLoginEnabled: false,
  passkeysEnabled: true,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/login",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next-auth/react", () => ({
  useSession: () => ({ status: "unauthenticated" }),
  signIn: vi.fn(),
}));
vi.mock("@/components/auth/auth-stage-font", () => ({
  authStageDisplayFont: { variable: "" },
}));
vi.mock("@/components/auth/auth-flow-shell", () => ({
  AuthFlowUtilities: () => null,
}));
vi.mock("@/components/auth/turnstile-field", () => ({
  useTurnstile: () => ({ enabled: false }),
  TurnstileField: () => null,
}));
vi.mock("@/hooks/use-deployment", () => ({
  useDeployment: () => runtime,
  useShowsWestaraLegal: () => true,
}));
vi.mock("@/hooks/use-captain-theme", () => ({
  useCaptainTheme: () => ({ preference: "system" }),
}));
vi.mock("@/hooks/use-passkeys-supported", () => ({
  usePasskeysSupported: () => true,
}));
vi.mock("@/lib/auth/passkey-client", () => ({
  cancelPasskeyPrompt: () => undefined,
  passkeyAutofillSupported: async () => false,
  signInWithPasskey: vi.fn(),
}));
vi.mock("@/lib/analytics/auth-conversion-funnel-client", () => ({
  trackAuthConversionEvent: () => undefined,
}));
vi.mock("@/lib/auth/auth-email-signin-client", () => ({
  // The letter is on its way for the whole test.
  signInWithEmail: () => new Promise(() => undefined),
}));
vi.mock("@/lib/auth/auth-credentials-signin-client", () => ({
  warmCredentialsCsrf: () => undefined,
  navigateAfterCredentialsSignIn: vi.fn(),
  signInWithCredentials: vi.fn(),
}));

import { LoginScreen } from "@/components/auth/login-screen";
import { SignUpScreen } from "@/components/auth/sign-up-screen";
import { clearPasswordLoginPreference } from "@/lib/auth/login-view-preference-client";
import en from "@/messages/en.json";

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  runtime.googleLoginEnabled = true;
  runtime.passkeysEnabled = true;
  clearPasswordLoginPreference();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

async function show(screen: ReactNode) {
  await act(async () =>
    root.render(
      <NextIntlClientProvider
        locale="en"
        messages={en}
        timeZone="Europe/Berlin"
      >
        {screen}
      </NextIntlClientProvider>,
    ),
  );
}

/** Fields, buttons and divider of the form, top to bottom. */
const ladder = () =>
  [
    ...host.querySelectorAll(
      ".auth-stage__body :is(input, .auth-btn, .auth-stage__or, .auth-link)",
    ),
  ].map((one) => {
    const kind = one.matches("input")
      ? "field"
      : one.matches(".auth-btn--main")
        ? "main"
        : one.matches(".auth-btn--plain")
          ? "outline"
          : one.matches(".auth-stage__or")
            ? "divider"
            : "link";
    return `${kind}: ${one.id || one.textContent}`;
  });

const login = en.auth.stage.login;

const press = (testId: string) =>
  act(async () =>
    host.querySelector<HTMLElement>(`[data-testid="${testId}"]`)?.click(),
  );

describe("the ladder of buttons", () => {
  it("puts the email link above Google and the passkey on /login", async () => {
    await show(<LoginScreen showSignUpLink />);
    expect(ladder()).toEqual([
      "field: magic-email",
      `main: ${login.sendLink}`,
      "divider: or",
      "outline: Continue with Google",
      `outline: ${login.passkey}`,
      `link: ${login.usePassword}`,
      "link: Start free",
    ]);
  });

  it("keeps one filled button in the password view", async () => {
    await show(<LoginScreen showSignUpLink />);
    await act(async () =>
      host
        .querySelector<HTMLElement>('[data-testid="login-use-password"]')
        ?.click(),
    );
    const rows = ladder();
    expect(rows.filter((row) => row.startsWith("main:"))).toEqual([
      "main: Sign in",
    ]);
    expect(rows.slice(rows.indexOf("main: Sign in"))).toEqual([
      "main: Sign in",
      "divider: or",
      "outline: Continue with Google",
      `outline: ${login.passkey}`,
      `link: ${login.linkInstead}`,
      "link: Start free",
    ]);
  });

  it("shows that the link is on its way", async () => {
    await show(<LoginScreen />);
    await press("login-use-password");
    const email = host.querySelector<HTMLInputElement>("#signin-email");
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set?.call(email, "ada@example.com");
      email?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const link = () => host.querySelector('[data-testid="login-use-link"]');
    expect(link()?.getAttribute("aria-busy")).toBeNull();
    await press("login-use-link");
    expect(link()?.getAttribute("aria-busy")).toBe("true");
    expect(link()?.querySelector("svg.animate-spin")).not.toBeNull();
  });

  it("moves the focus to the new title when the form changes", async () => {
    await show(<LoginScreen />);
    // Nobody asked for anything yet.
    expect(document.activeElement).toBe(document.body);
    for (const button of ["login-use-password", "login-use-link"]) {
      await press(button);
      expect(document.activeElement).toBe(host.querySelector("h1"));
    }
  });

  it("puts the email link above Google on /sign-up", async () => {
    await show(<SignUpScreen trialDays={30} />);
    expect(ladder().slice(0, 4)).toEqual([
      "field: signup-email",
      "main: Start free",
      "divider: or",
      "outline: Continue with Google",
    ]);
    expect(host.querySelectorAll(".auth-btn")).toHaveLength(2);
  });

  it("draws no divider when there is nothing below it", async () => {
    runtime.googleLoginEnabled = false;
    runtime.passkeysEnabled = false;
    await show(<LoginScreen />);
    expect(host.querySelector(".auth-stage__or")).toBeNull();
    expect(host.querySelectorAll(".auth-btn")).toHaveLength(1);
    await show(<SignUpScreen />);
    expect(host.querySelector(".auth-stage__or")).toBeNull();
  });
});
