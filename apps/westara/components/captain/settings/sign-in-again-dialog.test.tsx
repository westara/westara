/**
 * @vitest-environment happy-dom
 */
import { NextIntlClientProvider } from "next-intl";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SignInAgainDialog } from "@/components/captain/settings/sign-in-again-dialog";
import en from "@/messages/en.json";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  supported: true as boolean | null,
  confirm: vi.fn(),
  cancelPrompt: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock("@/hooks/use-passkeys-supported", () => ({
  usePasskeysSupported: () => mocks.supported,
}));
vi.mock("@/lib/auth/passkey-client", () => ({
  confirmWithPasskey: mocks.confirm,
  cancelPasskeyPrompt: mocks.cancelPrompt,
}));
vi.mock("@/lib/auth/sign-out-client", () => ({
  signOutCaptain: mocks.signOut,
}));

const copy = en.profile.passkeys;
const onConfirmed = vi.fn();
let root: Root;

const text = () => document.body.textContent ?? "";
const alert = () => document.querySelector('[role="alert"]')?.textContent;
const button = (label: string) =>
  [...document.querySelectorAll("button")].find(
    (el) => el.textContent === label,
  );
const press = (label: string) =>
  act(async () => {
    const found = button(label);
    if (!found) throw new Error(`no ${label}: ${text()}`);
    found.click();
  });

function Page({ canConfirm }: { canConfirm: boolean }) {
  const [open, setOpen] = useState(true);
  return (
    <SignInAgainDialog
      open={open}
      onOpenChange={setOpen}
      canConfirm={canConfirm}
      onConfirmed={onConfirmed}
    />
  );
}

const show = (canConfirm = true) =>
  act(async () =>
    root.render(
      // The real texts: a missing one must fail here.
      <NextIntlClientProvider
        locale="en"
        messages={en}
        onError={(error) => {
          throw error;
        }}
      >
        <Page canConfirm={canConfirm} />
      </NextIntlClientProvider>,
    ),
  );

beforeEach(() => {
  vi.resetAllMocks();
  mocks.supported = true;
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
});

describe("SignInAgainDialog", () => {
  it("confirms in place and goes on with the change", async () => {
    mocks.confirm.mockResolvedValue({ kind: "confirmed" });
    await show();
    expect(text()).toContain("Is it you?");
    expect(text()).toContain("more than 15 minutes old");
    await press("Confirm with passkey");
    expect(onConfirmed).toHaveBeenCalledOnce();
    expect(text()).not.toContain(copy.confirmTitle);
    expect(mocks.signOut).not.toHaveBeenCalled();
  });

  it("keeps signing in again as the other way", async () => {
    await show();
    await press(copy.reauthConfirm);
    expect(mocks.signOut).toHaveBeenCalledWith({
      callbackUrl: "/login?callbackUrl=%2Fsettings%2Fsecurity",
    });
    expect(mocks.confirm).not.toHaveBeenCalled();
  });

  it.each([
    ["the account cannot confirm", false, true],
    ["this browser has no passkeys", true, false],
  ])("asks to sign in again when %s", async (_label, canConfirm, supported) => {
    mocks.supported = supported;
    await show(canConfirm);
    expect(text()).toContain(copy.reauthDesc);
    expect(button(copy.confirmAction)).toBeUndefined();
    await press(copy.reauthConfirm);
    expect(mocks.signOut).toHaveBeenCalledOnce();
  });

  it("says nothing after a closed device window and can try again", async () => {
    mocks.confirm.mockResolvedValueOnce({ kind: "cancelled" });
    mocks.confirm.mockResolvedValueOnce({ kind: "confirmed" });
    await show();
    await press(copy.confirmAction);
    expect(alert()).toBeUndefined();
    expect(onConfirmed).not.toHaveBeenCalled();
    await press(copy.confirmAction);
    expect(onConfirmed).toHaveBeenCalledOnce();
  });

  it.each([
    ["refused", copy.confirmRefused],
    ["rate-limited", copy.confirmRateLimited],
    ["no-answer", copy.confirmNoAnswer],
  ])("gives the reason and the next step (%s)", async (reason, message) => {
    mocks.confirm.mockResolvedValue({ kind: "failed", reason });
    await show();
    await press(copy.confirmAction);
    expect(alert()).toBe(message);
    expect(onConfirmed).not.toHaveBeenCalled();
    expect(button(copy.reauthConfirm)).toBeDefined();
  });

  it("falls back when passkeys were paused meanwhile", async () => {
    mocks.confirm.mockResolvedValue({ kind: "unavailable" });
    await show();
    await press(copy.confirmAction);
    expect(text()).toContain(copy.confirmUnavailable);
    expect(text()).toContain(copy.reauthDesc);
    expect(button(copy.confirmAction)).toBeUndefined();
  });

  it("does nothing any more once it was closed", async () => {
    let answer: (result: unknown) => void = () => undefined;
    mocks.confirm.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    await show();
    await press(copy.confirmAction);
    await press(en.common.dialog.cancel);
    expect(mocks.cancelPrompt).toHaveBeenCalledOnce();
    expect(mocks.confirm.mock.calls[0]?.[0].aborted).toBe(true);
    await act(async () => answer({ kind: "confirmed" }));
    expect(onConfirmed).not.toHaveBeenCalled();
  });
});
