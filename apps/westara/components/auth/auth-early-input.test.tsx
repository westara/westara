/**
 * @vitest-environment happy-dom
 *
 * The time between the first paint and React taking over. Before this guard
 * the browser sent the form itself: `/login?email=…` was loaded, no letter
 * went out, and typed text was gone.
 */
import { NextIntlClientProvider } from "next-intl";
import { type ReactNode, useState } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.hoisted(() => vi.fn(async () => true));

vi.mock("next/navigation", () => ({
  usePathname: () => "/sign-up",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next-auth/react", () => ({
  useSession: () => ({ status: "unauthenticated" }),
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
vi.mock("@/hooks/use-email-link", () => ({
  useEmailLink: () => ({
    turnstile: {},
    sent: null,
    sending: false,
    error: null,
    setError: vi.fn(),
    send,
  }),
}));
vi.mock("@/components/auth/auth-inbox-step", () => ({
  AuthInboxStep: () => null,
  EmailLinkCheck: () => null,
}));
vi.mock("@/hooks/use-deployment", () => ({
  useDeployment: () => ({ mode: "saas", emailDeliveryConfigured: true }),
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
}));

import { AuthEarlyInput } from "@/components/auth/auth-early-input";
import { SignUpScreen } from "@/components/auth/sign-up-screen";
import {
  AUTH_EARLY_GIVE_UP_MS,
  AUTH_EARLY_INPUT_SCRIPT,
  AUTH_EARLY_SUBMIT_ATTRIBUTE,
  releaseAuthEarlyInput,
} from "@/lib/auth/auth-early-input-shared";
import en from "@/messages/en.json";

const EMAIL = "someone@example.com";

let host: HTMLDivElement;
let root: Root | null = null;

beforeEach(() => {
  send.mockClear();
  host = document.createElement("div");
  document.body.append(host);
});
afterEach(() => {
  root?.unmount();
  root = null;
  window.__wstAuthEarly?.stop();
  host.remove();
});

/** The page as it arrives: HTML and the inline script, no React yet. */
function arrive(ui: ReactNode) {
  host.innerHTML = renderToString(ui);
  new Function(AUTH_EARLY_INPUT_SCRIPT)();
}

/** No `act` here: it would hold back the updates whose order is under test. */
async function reactTakesOver(ui: ReactNode) {
  root = hydrateRoot(host, ui);
  await vi.waitFor(() => expect(window.__wstAuthEarly).toBeUndefined());
  await new Promise((resolve) => setTimeout(resolve, 20));
}

const field = (id: string) =>
  host.querySelector<HTMLInputElement>(`#${id}`) as HTMLInputElement;

function type(id: string, value: string) {
  field(id).value = value;
  field(id).dispatchEvent(new Event("input", { bubbles: true }));
}

/** True when the browser would have sent the form itself. */
function pressEnter(form: HTMLFormElement | null) {
  return form?.dispatchEvent(
    new Event("submit", { bubbles: true, cancelable: true }),
  );
}

const signUp = (
  <NextIntlClientProvider locale="en" messages={en} timeZone="Europe/Berlin">
    <SignUpScreen />
  </NextIntlClientProvider>
);

describe("before React takes over", () => {
  it("holds an early submit and sends it once the page is ready", async () => {
    arrive(signUp);
    type("signup-email", EMAIL);
    expect(pressEnter(field("signup-email").form)).toBe(false);
    expect(
      document.documentElement.hasAttribute(AUTH_EARLY_SUBMIT_ATTRIBUTE),
    ).toBe(true);
    expect(send).not.toHaveBeenCalled();

    await reactTakesOver(signUp);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ email: EMAIL }),
    );
    expect(field("signup-email").value).toBe(EMAIL);
    expect(
      document.documentElement.hasAttribute(AUTH_EARLY_SUBMIT_ATTRIBUTE),
    ).toBe(false);
  });

  it("takes an address the browser filled in without an event", async () => {
    arrive(signUp);
    field("signup-email").value = EMAIL;
    pressEnter(field("signup-email").form);
    await reactTakesOver(signUp);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ email: EMAIL }),
    );
  });

  it("keeps typed text and sends nothing nobody asked for", async () => {
    arrive(signUp);
    type("signup-email", EMAIL);
    await reactTakesOver(signUp);
    expect(send).not.toHaveBeenCalled();
    // In React too, not only on screen: the person's own click sends it.
    pressEnter(field("signup-email").form);
    await vi.waitFor(() =>
      expect(send).toHaveBeenCalledWith(
        expect.objectContaining({ email: EMAIL }),
      ),
    );
    expect(field("signup-email").value).toBe(EMAIL);
  });

  it("lets go of the page, and of what was typed", async () => {
    arrive(signUp);
    type("signup-email", EMAIL);
    await reactTakesOver(signUp);
    expect(window.__wstAuthEarly).toBeUndefined();
    pressEnter(field("signup-email").form);
    expect(
      document.documentElement.hasAttribute(AUTH_EARLY_SUBMIT_ATTRIBUTE),
    ).toBe(false);
  });

  it("leaves a form with its own address to the browser", () => {
    arrive(
      <div className="auth-stage">
        <form method="post" action="/api/notes/confirm" id="plain">
          <button type="submit">ok</button>
        </form>
      </div>,
    );
    expect(pressEnter(host.querySelector("form"))).toBe(true);
    expect(window.__wstAuthEarly?.form).toBeNull();
  });

  it("restores email and password together, and never a locked field", async () => {
    const onSubmit = vi.fn();
    const onLocked = vi.fn();
    function TwoFields() {
      const [email, setEmail] = useState("");
      const [password, setPassword] = useState("");
      return (
        <div className="auth-stage">
          <AuthEarlyInput />
          <form
            onSubmit={(event) => {
              event.preventDefault();
              onSubmit(email, password);
            }}
          >
            <input
              id="a"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
            <input
              id="b"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <input
              id="c"
              readOnly
              value="invited@example.com"
              onChange={onLocked}
            />
          </form>
        </div>
      );
    }
    arrive(<TwoFields />);
    type("a", EMAIL);
    type("b", "a long test phrase");
    pressEnter(field("a").form);
    await reactTakesOver(<TwoFields />);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith(EMAIL, "a long test phrase");
    expect(onLocked).not.toHaveBeenCalled();
  });

  it("does not touch a field somebody is still typing in", async () => {
    arrive(signUp);
    type("signup-email", EMAIL);
    const input = field("signup-email");
    const native = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    ) as PropertyDescriptor;
    const writes = vi.fn();
    Object.defineProperty(HTMLInputElement.prototype, "value", {
      ...native,
      set(value: string) {
        writes(value);
        native.set?.call(this, value);
      },
    });
    try {
      await reactTakesOver(signUp);
    } finally {
      Object.defineProperty(HTMLInputElement.prototype, "value", native);
    }
    expect(writes).not.toHaveBeenCalledWith("");
    pressEnter(input.form);
    await vi.waitFor(() =>
      expect(send).toHaveBeenCalledWith(
        expect.objectContaining({ email: EMAIL }),
      ),
    );
  });

  /** What React leaves behind when it shows another form than the server. */
  function swapForm(html: string) {
    const stage = host.querySelector(".auth-stage") as HTMLElement;
    stage.innerHTML = html;
    const form = stage.querySelector("form") as HTMLFormElement;
    form.requestSubmit = vi.fn();
    return form;
  }

  it("sends the new form when React had to build it again", async () => {
    arrive(signUp);
    type("signup-email", EMAIL);
    pressEnter(field("signup-email").form);
    const form = swapForm(
      '<form><input id="signup-email" type="email"></form>',
    );
    releaseAuthEarlyInput();
    await vi.waitFor(() => expect(form.requestSubmit).toHaveBeenCalledOnce());
    expect(field("signup-email").value).toBe(EMAIL);
  });

  it("carries the address to the password form, and does not send it", async () => {
    arrive(signUp);
    type("signup-email", EMAIL);
    pressEnter(field("signup-email").form);
    const form = swapForm(
      '<form><input id="signin-email" type="email"><input id="signin-password" type="password"></form>',
    );
    releaseAuthEarlyInput();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(field("signin-email").value).toBe(EMAIL);
    expect(field("signin-password").value).toBe("");
    expect(form.requestSubmit).not.toHaveBeenCalled();
  });

  describe("when the scripts never arrive", () => {
    const reload = vi.fn();
    beforeEach(() => {
      reload.mockClear();
      vi.useFakeTimers();
      vi.spyOn(window.location, "reload").mockImplementation(reload);
    });
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it("starts the page again after a held submit", () => {
      arrive(signUp);
      type("signup-email", EMAIL);
      vi.advanceTimersByTime(AUTH_EARLY_GIVE_UP_MS * 2);
      expect(reload).not.toHaveBeenCalled();

      pressEnter(field("signup-email").form);
      pressEnter(field("signup-email").form);
      vi.advanceTimersByTime(AUTH_EARLY_GIVE_UP_MS - 1);
      expect(reload).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(reload).toHaveBeenCalledOnce();
    });

    it("waits as long as files are still loading", () => {
      const state = vi
        .spyOn(document, "readyState", "get")
        .mockReturnValue("interactive");
      arrive(signUp);
      pressEnter(field("signup-email").form);
      vi.advanceTimersByTime(AUTH_EARLY_GIVE_UP_MS * 5);
      expect(reload).not.toHaveBeenCalled();
      state.mockReturnValue("complete");
      window.dispatchEvent(new Event("load"));
      vi.advanceTimersByTime(AUTH_EARLY_GIVE_UP_MS);
      expect(reload).toHaveBeenCalledOnce();
    });

    it("does not reload once React has taken over", () => {
      arrive(signUp);
      pressEnter(field("signup-email").form);
      window.__wstAuthEarly?.stop();
      vi.advanceTimersByTime(AUTH_EARLY_GIVE_UP_MS * 2);
      expect(reload).not.toHaveBeenCalled();
    });
  });
});
