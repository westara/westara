/**
 * @vitest-environment happy-dom
 */
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SignInEmailSettings } from "@/components/captain/settings/sign-in-email-settings";
import en from "@/messages/en.json";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  signOut: vi.fn(),
  fetch: vi.fn(),
  success: vi.fn(),
  confirm: vi.fn(),
}));
vi.mock("@/hooks/use-passkeys-supported", () => ({
  usePasskeysSupported: () => true,
}));
vi.mock("@/lib/auth/passkey-client", () => ({
  confirmWithPasskey: mocks.confirm,
  cancelPasskeyPrompt: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
  usePathname: () => "/settings/security",
}));
vi.mock("@/lib/auth/sign-out-client", () => ({
  signOutCaptain: mocks.signOut,
}));
vi.mock("@/lib/captain/toast/captain-toast", () => ({
  toast: { success: mocks.success, error: vi.fn() },
}));

const { email: copy, passkeys, toasts } = en.profile;
let root: Root;
type Props = Parameters<typeof SignInEmailSettings>[0];

const text = () => document.body.textContent ?? "";
const press = (label: string) =>
  act(async () => {
    const found = [...document.querySelectorAll("button")].find((el) =>
      el.textContent?.includes(label),
    );
    if (!found) throw new Error(`no ${label}: ${text()}`);
    found.click();
  });
const type = (selector: string, value: string) =>
  act(async () => {
    const input = document.querySelector<HTMLInputElement>(selector);
    if (!input) throw new Error(`no ${selector}`);
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
const submit = () =>
  act(async () => {
    document
      .querySelector("#email-change-form")
      ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
const answer = (status: number, body: unknown) =>
  mocks.fetch.mockResolvedValueOnce(
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );
const sent = () => {
  const [url, init] = mocks.fetch.mock.calls.at(-1) ?? [];
  return [url, init?.method, init?.body ? JSON.parse(init.body) : null];
};

async function show(props: Partial<Props> = {}) {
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
        <SignInEmailSettings
          email="old@example.com"
          verified
          hasPassword
          twoFactorEnabled={false}
          change={{ byLink: true, pendingEmail: null, recentSignIn: false }}
          canConfirm={false}
          {...props}
        />
      </NextIntlClientProvider>,
    ),
  );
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

describe("SignInEmailSettings", () => {
  it("sends a link", async () => {
    await show();
    await press(copy.expand);
    expect(text()).toContain(copy.linkDescription);
    await type("#profile-new-email", " new@example.com ");
    await type("#profile-email-password", "right");
    answer(200, { ok: true, pendingEmail: "new@example.com" });
    await submit();
    expect(sent()).toEqual([
      "/api/settings/email",
      "PATCH",
      { newEmail: "new@example.com", currentPassword: "right" },
    ]);
    expect(mocks.success).toHaveBeenCalledWith(toasts.emailLinkSent);
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("shows a mistake at its field and keeps what was typed", async () => {
    await show();
    await press(copy.expand);
    await type("#profile-new-email", "new@example.com");
    await type("#profile-email-password", "guess");
    answer(400, {
      error: "Current password is incorrect.",
      code: "INVALID_CURRENT_PASSWORD",
    });
    await submit();
    const field = document.querySelector<HTMLInputElement>(
      "#profile-email-password",
    );
    expect(field?.getAttribute("aria-invalid")).toBe("true");
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(
      en.common.error.api.currentPasswordWrong,
    );
    expect(
      document.querySelector<HTMLInputElement>("#profile-new-email")?.value,
    ).toBe("new@example.com");
  });

  it("without a password it asks for a fresh sign-in first", async () => {
    await show({ hasPassword: false });
    await press(copy.expand);
    expect(document.querySelector("#profile-new-email")).toBeNull();
    expect(text()).toContain(passkeys.reauthDesc);
    await press(passkeys.reauthConfirm);
    expect(mocks.signOut).toHaveBeenCalledWith({
      callbackUrl: "/login?callbackUrl=%2Fsettings%2Fsecurity",
    });
  });

  it("without a password but freshly signed in, only the address is asked", async () => {
    await show({
      hasPassword: false,
      change: { byLink: true, pendingEmail: null, recentSignIn: true },
    });
    await press(copy.expand);
    expect(document.querySelector("#profile-email-password")).toBeNull();
    await type("#profile-new-email", "new@example.com");
    // The 15 minutes ended while the sheet was open.
    answer(403, { error: "x", code: "RECENT_SIGN_IN_REQUIRED" });
    await submit();
    expect(text()).toContain(passkeys.reauthDesc);
  });

  it("goes on in place after a passkey confirmed the person", async () => {
    mocks.confirm.mockResolvedValue({ kind: "confirmed" });
    await show({ hasPassword: false, canConfirm: true });
    await press(copy.expand);
    expect(document.querySelector("#profile-new-email")).toBeNull();
    await press(passkeys.confirmAction);
    await type("#profile-new-email", "new@example.com");
    // Took longer than the confirmation lasts: asked once more, typed once.
    answer(403, { error: "x", code: "RECENT_SIGN_IN_REQUIRED" });
    await submit();
    expect(text()).toContain(passkeys.confirmDesc);
    answer(200, { ok: true, pendingEmail: "new@example.com" });
    await press(passkeys.confirmAction);
    expect(sent()).toEqual([
      "/api/settings/email",
      "PATCH",
      { newEmail: "new@example.com" },
    ]);
    expect(mocks.success).toHaveBeenCalledWith(toasts.emailLinkSent);
    expect(mocks.signOut).not.toHaveBeenCalled();
  });

  it("asks for the code when two-factor is on", async () => {
    await show({ twoFactorEnabled: true });
    await press(copy.expand);
    await type("#profile-new-email", "new@example.com");
    await type("#profile-email-password", "right");
    await submit();
    expect(mocks.fetch).not.toHaveBeenCalled();
    await type("#profile-email-totp", "123456");
    answer(200, { ok: true, pendingEmail: "new@example.com" });
    await submit();
    expect(sent()[2]).toMatchObject({ totpCode: "123456" });
  });

  describe("while a change waits", () => {
    const change = {
      byLink: true,
      pendingEmail: "new@example.com",
      recentSignIn: false,
    };

    it("shows both addresses, sends again and cancels", async () => {
      await show({ change });
      expect(text()).toContain("old@example.com");
      expect(text()).toContain("new@example.com");
      answer(200, { ok: true, pendingEmail: "new@example.com" });
      await press(copy.resend);
      expect(sent()).toEqual(["/api/settings/email/pending", "POST", null]);
      answer(200, { ok: true });
      await press(copy.cancelChange);
      expect(sent()).toEqual(["/api/settings/email/pending", "DELETE", null]);
      expect(mocks.success).toHaveBeenLastCalledWith(
        toasts.emailChangeCancelled,
      );
    });

    it("looks again when it was confirmed meanwhile", async () => {
      await show({ change });
      answer(404, { error: "x", code: "EMAIL_CHANGE_NOT_FOUND" });
      await press(copy.resend);
      expect(mocks.refresh).toHaveBeenCalled();
      expect(mocks.success).not.toHaveBeenCalled();
    });

    it("refreshes when the person comes back from the link", async () => {
      await show({ change });
      await act(async () => {
        document.dispatchEvent(new Event("visibilitychange"));
      });
      expect(mocks.refresh).toHaveBeenCalled();
    });
  });

  it("self-hosted changes at once and needs a password", async () => {
    const change = { byLink: false, pendingEmail: null, recentSignIn: true };
    await show({ change });
    await press(copy.expand);
    expect(text()).toContain(copy.description);
    await type("#profile-new-email", "new@example.com");
    await type("#profile-email-password", "right");
    answer(200, { ok: true, email: "new@example.com" });
    await submit();
    expect(mocks.success.mock.calls[0]?.[0]).toBe(toasts.emailUpdated);
    await show({ change, hasPassword: false });
    await press(copy.expand);
    expect(text()).toContain(copy.needPassword);
  });
});
