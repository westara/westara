/**
 * @vitest-environment happy-dom
 */
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ConfirmEmailChangeScreen,
  type ConfirmEmailChangeState,
} from "@/components/auth/confirm-email-change-screen";
import en from "@/messages/en.json";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  signOut: vi.fn(),
  signIn: vi.fn(),
  navigate: vi.fn(),
  fetch: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/confirm-email",
}));
vi.mock("@/lib/auth/sign-out-client", () => ({
  signOutCaptain: mocks.signOut,
}));
vi.mock("@/lib/auth/auth-credentials-signin-client", () => ({
  warmCredentialsCsrf: () => undefined,
  signInWithCredentials: mocks.signIn,
  navigateAfterCredentialsSignIn: mocks.navigate,
}));
vi.mock("@/components/auth/turnstile-field", () => ({
  TurnstileField: () => null,
  useTurnstile: () => ({ enabled: false, waitForToken: async () => "" }),
}));
vi.mock("@/components/auth/auth-flow-shell", () => ({
  AuthFlowUtilities: () => null,
}));
vi.mock("@/hooks/use-captain-theme", () => ({
  useCaptainTheme: () => ({ preference: "system" }),
}));
vi.mock("@/components/auth/auth-stage-font", () => ({
  authStageDisplayFont: { variable: "" },
}));

const TOKEN = "t".repeat(64);
const copy = en.auth.stage.confirmEmail;
const plain = (rich: string) => rich.replace(/<\/?em>/g, "");
let root: Root;

const text = () => document.body.textContent ?? "";
const button = (label: string) => {
  const found = [...document.querySelectorAll("button, a")].find((el) =>
    el.textContent?.includes(label),
  );
  if (!found) throw new Error(`no ${label}: ${text()}`);
  return found as HTMLElement;
};
const press = (label: string) =>
  act(async () => {
    button(label).click();
  });
const answer = (status: number, code?: string) =>
  mocks.fetch.mockResolvedValueOnce(
    new Response(JSON.stringify({ code }), { status }),
  );
const sent = () => JSON.parse(mocks.fetch.mock.calls.at(-1)?.[1].body);

async function show(
  initial: ConfirmEmailChangeState,
  props: Partial<Parameters<typeof ConfirmEmailChangeScreen>[0]> = {},
) {
  await act(async () =>
    root.render(
      // The real texts: a missing one must fail here.
      <NextIntlClientProvider
        locale="en"
        messages={en}
        onError={(error) => {
          throw error;
        }}
      >
        <ConfirmEmailChangeScreen
          initial={initial}
          email="new@example.com"
          token={TOKEN}
          hasPassword
          signedIn={initial === "confirm"}
          otherAccount={false}
          {...props}
        />
      </NextIntlClientProvider>,
    ),
  );
}

async function enter(password: string) {
  const input = document.querySelector<HTMLInputElement>("#confirm-password");
  if (!input) throw new Error("no password field");
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set?.call(input, password);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => {
    document
      .querySelector("form")
      ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("fetch", mocks.fetch);
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("ConfirmEmailChangeScreen", () => {
  it("does nothing until the button is pressed", async () => {
    await show("confirm");
    expect(text()).toContain("new@example.com");
    expect(mocks.fetch).not.toHaveBeenCalled();
    answer(200);
    await press(copy.changeCta);
    expect(sent()).toEqual({ token: TOKEN });
    expect(text()).toContain(plain(copy.doneTitle));
    expect(button(copy.toSecurity).getAttribute("href")).toBe(
      "/settings/security",
    );
  });

  it.each([
    [true, copy.changePasswordSub],
    [false, copy.signInFirstSub],
  ])(
    "asks who it is when the session ended (password: %s)",
    async (hasPassword, next) => {
      await show("confirm", { hasPassword });
      answer(400, "PASSWORD_REQUIRED");
      await press(copy.changeCta);
      expect(text()).toContain(next);
    },
  );

  it("confirms with the password and signs in with the new address", async () => {
    await show("password");
    answer(200);
    mocks.signIn.mockResolvedValue({ ok: true });
    await enter("right");
    expect(sent()).toEqual({ token: TOKEN, password: "right" });
    expect(mocks.signIn.mock.calls[0]?.[0]).toMatchObject({
      email: "new@example.com",
      password: "right",
    });
    expect(mocks.navigate).toHaveBeenCalledWith("/settings/security");
  });

  it("keeps the form after a wrong password", async () => {
    await show("password");
    answer(400, "WRONG_PASSWORD");
    await enter("guess");
    expect(document.querySelector('[role="alert"]')?.textContent).toContain(
      copy.wrongPassword,
    );
    expect(mocks.signIn).not.toHaveBeenCalled();
    expect(document.querySelector("#confirm-password")).not.toBeNull();
  });

  it("asks for a password before it sends anything", async () => {
    await show("password");
    await enter("");
    expect(text()).toContain(copy.passwordMissing);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("says it is confirmed when only the sign-in failed", async () => {
    await show("password");
    answer(200);
    mocks.signIn.mockResolvedValue({ ok: false });
    await enter("right");
    expect(text()).toContain(plain(copy.doneTitle));
    expect(button("Sign in").getAttribute("href")).toContain(
      "email=new%40example.com",
    );
  });

  const back = `/login?callbackUrl=${encodeURIComponent(`/confirm-email?token=${TOKEN}`)}`;

  it("comes back here after a sign-in without a password", async () => {
    await show("sign-in", { hasPassword: false });
    expect(document.querySelector("#confirm-password")).toBeNull();
    await press("Sign in");
    expect(mocks.push).toHaveBeenCalledWith(back);
  });

  it("signs somebody else out first", async () => {
    await show("password", { otherAccount: true });
    await press(copy.otherWay);
    expect(mocks.signOut).toHaveBeenCalledWith({ callbackUrl: back });
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it.each([
    [409, "EMAIL_EXISTS", copy.taken],
    [429, "RATE_LIMIT", en.auth.errors.rateLimited],
    [500, undefined, en.auth.errors.configuration],
  ])("explains %s and lets the person try again", async (status, code, key) => {
    await show("confirm");
    answer(status, code);
    await press(copy.changeCta);
    expect(document.querySelector('[role="alert"]')?.textContent).toContain(
      key,
    );
    expect(button(copy.changeCta)).toBeTruthy();
  });

  it("offers a way on when the link is no good", async () => {
    await show("confirm");
    answer(400, "LINK_INVALID");
    await press(copy.changeCta);
    expect(text()).toContain(plain(en.auth.stage.confirm.invalidTitle));
    expect(button(copy.toSecurity).getAttribute("href")).toBe(
      "/settings/security",
    );
  });
});
