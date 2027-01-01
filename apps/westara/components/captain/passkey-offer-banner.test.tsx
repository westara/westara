/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PasskeyOfferBanner } from "@/components/captain/passkey-offer-banner";
import {
  isPasskeySettledOnDevice,
  notePasskeyUsedHere,
  settlePasskeyOnDevice,
} from "@/lib/auth/passkey-device-shared";
import { setNamePromptVisible } from "@/lib/captain/profile/name-prompt-visible-shared";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const state = vi.hoisted(() => ({
  path: "/bridge",
  session: {
    user: { id: "u1" },
    signInProvider: "email",
    signInAt: 0,
  },
  supported: true,
}));
const captainFetchJson = vi.hoisted(() => vi.fn());
const addPasskey = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  message: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => state.path,
  useRouter: () => ({ push }),
}));
vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: state.session }),
}));
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/hooks/use-passkeys-supported", () => ({
  usePasskeysSupported: () => state.supported,
}));
vi.mock("@/lib/api/captain-fetch-shared", () => ({ captainFetchJson }));
vi.mock("@/lib/auth/passkey-client", () => ({ addPasskey }));
vi.mock("@/lib/captain/toast/captain-toast", () => ({ toast }));
vi.mock("@/components/captain/settings/sign-in-again-dialog", () => ({
  SignInAgainDialog: (props: {
    open: boolean;
    canConfirm: boolean;
    onConfirmed: () => void;
  }) =>
    props.open
      ? createElement(
          "button",
          {
            "data-testid": "sign-in-again",
            "data-can-confirm": props.canConfirm,
            type: "button",
            onClick: props.onConfirmed,
          },
          "confirm",
        )
      : null,
}));

const FIRST = { show: true, later: false, anotherDevice: false };
const ANOTHER = { show: true, later: false, anotherDevice: true };
const NONE = { show: false, later: false, anotherDevice: false };

let root: Root;
const visit = (path: string) =>
  act(async () => {
    state.path = path;
    root.render(
      createElement(PasskeyOfferBanner, {
        onboardingCompletedAt: "2026-01-01T00:00:00.000Z",
      }),
    );
  });
const byTestId = (id: string) =>
  document.querySelector(`[data-testid="${id}"]`);
const offer = () => byTestId("passkey-offer");
const press = (label: string) =>
  act(async () => {
    const button = [...document.querySelectorAll("button")].find(
      (node) =>
        node.textContent === label || node.getAttribute("aria-label") === label,
    );
    button?.click();
  });

beforeEach(() => {
  state.session.signInAt = Date.now() - 60_000;
  state.session.signInProvider = "email";
  state.supported = true;
  window.localStorage.clear();
  vi.clearAllMocks();
  captainFetchJson.mockResolvedValue(FIRST);
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
});

describe("PasskeyOfferBanner", () => {
  it("is gone after the person added one on the security page", async () => {
    await visit("/bridge");
    expect(offer()).not.toBeNull();
    await visit("/settings/security");
    expect(offer()).toBeNull();

    // The server knows of one and asks about "this device too". The security
    // page has noted that this device has it.
    settlePasskeyOnDevice("u1");
    captainFetchJson.mockResolvedValue(ANOTHER);
    await visit("/bridge");
    expect(offer()).toBeNull();
  });

  it("shows the offer again on the next page after a cancelled try", async () => {
    addPasskey.mockResolvedValue({ kind: "cancelled" });
    await visit("/bridge");
    await press("action");
    expect(offer()?.textContent).toContain("cancelled");
    await visit("/accounts");
    expect(offer()).not.toBeNull();
    expect(offer()?.textContent).not.toContain("cancelled");
  });

  it("asks nothing where the browser has no passkeys", async () => {
    state.supported = false;
    await visit("/bridge");
    expect(captainFetchJson).not.toHaveBeenCalled();
    expect(offer()).toBeNull();
  });

  it("asks again on the next page while the first account is missing", async () => {
    captainFetchJson.mockResolvedValue({ ...NONE, later: true });
    await visit("/bridge");
    expect(offer()).toBeNull();
    captainFetchJson.mockResolvedValue(FIRST);
    await visit("/accounts");
    expect(offer()).not.toBeNull();
    await visit("/budget");
    expect(captainFetchJson).toHaveBeenCalledTimes(2);
  });

  it("adds a passkey with one press", async () => {
    addPasskey.mockResolvedValue({ kind: "added", passkey: {} });
    await visit("/bridge");
    await press("action");
    expect(addPasskey).toHaveBeenCalledOnce();
    expect(toast.success).toHaveBeenCalledOnce();
    expect(offer()).toBeNull();
  });

  it("stays calm when the device window is closed, and keeps the challenge", async () => {
    const unused = { options: {}, until: 1 };
    addPasskey.mockResolvedValue({ kind: "cancelled", unused });
    await visit("/bridge");
    await press("action");
    expect(offer()?.textContent).toContain("cancelled");
    expect(toast.error).not.toHaveBeenCalled();
    await press("action");
    expect(addPasskey).toHaveBeenLastCalledWith(
      expect.objectContaining({ unused }),
    );
  });

  it("asks to sign in again, or for the code, where the server wants it", async () => {
    await visit("/bridge");
    addPasskey.mockResolvedValue({
      kind: "failed",
      code: "RECENT_SIGN_IN_REQUIRED",
    });
    await press("action");
    expect(byTestId("sign-in-again")).not.toBeNull();
    addPasskey.mockResolvedValue({
      kind: "failed",
      code: "TWO_FACTOR_REQUIRED",
    });
    await press("action");
    expect(push).toHaveBeenCalledWith("/settings/security#passkeys");
  });

  it("adds the passkey after another one confirmed the person", async () => {
    captainFetchJson.mockResolvedValue(ANOTHER);
    await visit("/bridge");
    addPasskey.mockResolvedValueOnce({
      kind: "failed",
      code: "RECENT_SIGN_IN_REQUIRED",
    });
    await press("action");
    const dialog = byTestId("sign-in-again");
    expect(dialog?.getAttribute("data-can-confirm")).toBe("true");
    addPasskey.mockResolvedValueOnce({ kind: "added", passkey: {} });
    await press("confirm");
    expect(addPasskey).toHaveBeenCalledTimes(2);
    expect(offer()).toBeNull();
  });

  it("offers a password as the other way, and keeps a no on the server", async () => {
    await visit("/bridge");
    expect(offer()?.querySelector("a")?.getAttribute("href")).toBe(
      "/settings/security?password=1",
    );
    await press("decline");
    expect(offer()).toBeNull();
    expect(captainFetchJson).toHaveBeenLastCalledWith(
      "/api/settings/passkeys/offer",
      { method: "DELETE" },
    );
  });

  it("waits until the name question is answered", async () => {
    act(() => setNamePromptVisible(true));
    await visit("/bridge");
    expect(offer()).toBeNull();
    act(() => setNamePromptVisible(false));
    expect(offer()).not.toBeNull();
  });
});

describe("PasskeyOfferBanner on another device", () => {
  beforeEach(() => captainFetchJson.mockResolvedValue(ANOTHER));

  it("asks about this device and keeps a no on this device", async () => {
    await visit("/bridge");
    expect(offer()?.textContent).toContain("anotherDevice");
    expect(offer()?.querySelector("a")).toBeNull();
    await press("decline");
    expect(captainFetchJson).toHaveBeenCalledTimes(1);

    await visit("/settings/security");
    await visit("/bridge");
    expect(offer()).toBeNull();
  });

  it("stops once the device says that it has one", async () => {
    addPasskey.mockResolvedValue({ kind: "failed", code: "PASSKEY_EXISTS" });
    await visit("/bridge");
    await press("action");
    expect(toast.error).not.toHaveBeenCalled();
    expect(isPasskeySettledOnDevice("u1")).toBe(true);
    expect(offer()).toBeNull();
  });

  it("remembers a passkey that signed this person in here", async () => {
    notePasskeyUsedHere();
    state.session.signInProvider = "passkey";
    await visit("/bridge");
    expect(isPasskeySettledOnDevice("u1")).toBe(true);
    expect(isPasskeySettledOnDevice("u2")).toBe(false);

    state.session.signInProvider = "email";
    await visit("/accounts");
    expect(offer()).toBeNull();
  });
});
