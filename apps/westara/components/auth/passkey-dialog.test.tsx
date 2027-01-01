/**
 * @vitest-environment happy-dom
 *
 * When the device's own passkey window may open: after a press on the passkey
 * button on `/login`, and at no other time. Watched at the browser's own
 * `navigator.credentials.get`, with the real hook, client and library.
 */
import { NextIntlClientProvider } from "next-intl";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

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
vi.mock("@/components/auth/oauth-buttons", () => ({
  OauthButtons: () => null,
}));
vi.mock("@/components/auth/turnstile-field", () => ({
  useTurnstile: () => ({ enabled: false }),
  TurnstileField: () => null,
}));
vi.mock("@/hooks/use-deployment", () => ({
  useDeployment: () => ({
    mode: "saas",
    emailDeliveryConfigured: true,
    passkeysEnabled: true,
  }),
  useShowsWestaraLegal: () => true,
}));
vi.mock("@/hooks/use-captain-theme", () => ({
  useCaptainTheme: () => ({ preference: "system" }),
}));
vi.mock("@/lib/analytics/auth-conversion-funnel-client", () => ({
  trackAuthConversionEvent: () => undefined,
}));
vi.mock("@/lib/auth/auth-credentials-signin-client", () => ({
  warmCredentialsCsrf: () => undefined,
  navigateAfterCredentialsSignIn: vi.fn(),
  signInWithCredentials: vi.fn(),
  signInWithPasskeyToken: vi.fn(),
}));

import { LoginScreen } from "@/components/auth/login-screen";
import { SignUpScreen } from "@/components/auth/sign-up-screen";
import { clearPasswordLoginPreference } from "@/lib/auth/login-view-preference-client";
import en from "@/messages/en.json";

type Asked = CredentialRequestOptions & {
  /** What the browser does when the person closes the window. */
  refuse: (name: string) => void;
};

let asked: Asked[];
let host: HTMLDivElement;
let root: Root;
/** The server's answer to `/api/auth/passkey/options`, held back on request. */
let serverAnswers: Promise<void>;

const windows = () => asked.filter((one) => one.mediation !== "conditional");
const quiet = () => asked.filter((one) => one.mediation === "conditional");
const button = () =>
  host.querySelector<HTMLButtonElement>('[data-testid="login-passkey"]');

beforeEach(() => {
  asked = [];
  serverAnswers = Promise.resolve();
  clearPasswordLoginPreference();
  vi.stubGlobal(
    "PublicKeyCredential",
    Object.assign(() => undefined, {
      isConditionalMediationAvailable: async () => true,
    }),
  );
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      await serverAnswers;
      return Response.json({
        options: { challenge: "AAAA", rpId: "localhost" },
      });
    }),
  );
  Object.defineProperty(navigator, "credentials", {
    configurable: true,
    value: {
      get: (options: CredentialRequestOptions) =>
        new Promise((_, reject) => {
          options.signal?.addEventListener("abort", () =>
            reject(options.signal?.reason),
          );
          asked.push({
            ...options,
            refuse: (name) => reject(Object.assign(new Error(name), { name })),
          });
        }),
    },
  });
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  Reflect.deleteProperty(navigator, "credentials");
  vi.unstubAllGlobals();
});

/** Long enough for every request of this file to reach the browser. */
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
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
  await settle();
}

async function press(target: Element | null | undefined) {
  if (!(target instanceof HTMLElement)) throw new Error("Nothing to press.");
  await act(async () => target.click());
  await settle();
}

/** Press the passkey button while the server is slow. */
async function pressWhileServerIsSlow() {
  let answer = () => {};
  serverAnswers = new Promise((resolve) => {
    answer = resolve;
  });
  await press(button());
  expect(windows()).toHaveLength(0);
  return async () => {
    answer();
    await settle();
  };
}

describe("the device's passkey window", () => {
  it("stays shut when the sign-in page opens", async () => {
    await show(<LoginScreen />);
    expect(button()).not.toBeNull();
    expect(quiet()).toHaveLength(1);
    expect(windows()).toHaveLength(0);
  });

  it("asks the browser for nothing at all without its quiet list", async () => {
    vi.stubGlobal(
      "PublicKeyCredential",
      Object.assign(() => undefined, {
        isConditionalMediationAvailable: async () => false,
      }),
    );
    await show(<LoginScreen />);
    expect(button()).not.toBeNull();
    expect(asked).toHaveLength(0);
  });

  it("opens once for one press", async () => {
    await show(<LoginScreen />);
    await press(button());
    expect(windows()).toHaveLength(1);
    // One at a time: the quiet list has ended.
    expect(quiet().every((one) => one.signal?.aborted)).toBe(true);
  });

  it.each(["NotAllowedError", "AbortError"])(
    "says nothing and leaves the button in focus after %s",
    async (name) => {
      await show(<LoginScreen />);
      for (const times of [1, 2]) {
        await press(button());
        // A disabled button loses the focus, and Safari never gave it any.
        button()?.blur();
        await act(async () => windows().at(-1)?.refuse(name));
        await settle();
        expect(host.querySelector('[role="alert"]')).toBeNull();
        expect(host.querySelector('[role="status"]')).toBeNull();
        for (const words of [
          "passkeyFailed",
          "passkeyUnchecked",
          "passkeyCancelled",
        ] as const) {
          expect(host.textContent).not.toContain(en.auth.stage.login[words]);
        }
        expect(host.textContent).toContain(en.auth.stage.login.passkeyHint);
        expect(host.querySelector('[aria-invalid="true"]')).toBeNull();
        expect(button()?.disabled).toBe(false);
        expect(document.activeElement).toBe(button());
        expect(windows()).toHaveLength(times);
      }
    },
  );

  it("needs no address: an earlier hint about it goes away", async () => {
    await show(<LoginScreen />);
    await press(host.querySelector('button[type="submit"]'));
    expect(host.querySelector('[aria-invalid="true"]')).not.toBeNull();
    await press(button());
    expect(host.querySelector('[aria-invalid="true"]')).toBeNull();
    await act(async () => windows().at(-1)?.refuse("NotAllowedError"));
    await settle();
    expect(host.querySelector('[aria-invalid="true"]')).toBeNull();
  });

  it("does not follow to the sign-up page", async () => {
    await show(<LoginScreen />);
    const serverAnswersNow = await pressWhileServerIsSlow();
    await show(<SignUpScreen />);
    await serverAnswersNow();
    expect(host.querySelector("#signup-email")).not.toBeNull();
    expect(windows()).toHaveLength(0);
  });

  it("closes when the page is left while it is open", async () => {
    await show(<LoginScreen />);
    await press(button());
    await show(<SignUpScreen />);
    expect(windows()).toHaveLength(1);
    expect(asked.every((one) => one.signal?.aborted)).toBe(true);
  });

  it("does not open over the form for a new password", async () => {
    await show(<LoginScreen />);
    await press(host.querySelector('[data-testid="login-use-password"]'));
    const serverAnswersNow = await pressWhileServerIsSlow();
    await press(host.querySelector(".auth-field__aside"));
    expect(button()).toBeNull();
    await serverAnswersNow();
    expect(windows()).toHaveLength(0);
  });
});

describe("the sign-up page", () => {
  it("offers no passkey and asks the browser for none", async () => {
    await show(<SignUpScreen />);
    expect(host.querySelector("#signup-email")).not.toBeNull();
    expect(button()).toBeNull();
    expect(host.querySelector('input[autocomplete*="webauthn"]')).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
    expect(asked).toHaveLength(0);
  });
});
