/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PasskeysSettings } from "@/components/captain/settings/passkeys-settings";
import { isPasskeySettledOnDevice } from "@/lib/auth/passkey-device-shared";
import type { PasskeySettingsSnapshot } from "@/lib/auth/passkey-shared";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const addPasskey = vi.hoisted(() => vi.fn());
const confirmWithPasskey = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/passkey-client", () => ({
  addPasskey,
  confirmWithPasskey,
  cancelPasskeyPrompt: vi.fn(),
}));
const captainFetchJson = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/captain-fetch-shared", async (original) => ({
  ...(await original<typeof import("@/lib/api/captain-fetch-shared")>()),
  captainFetchJson,
}));
vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: { user: { id: "u1" } } }),
}));
vi.mock("@/hooks/use-passkeys-supported", () => ({
  usePasskeysSupported: () => true,
}));
vi.mock("@/hooks/use-format-locale", () => ({
  useFormatLocale: () => "en-DE",
}));
vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: () =>
    Object.assign((key: string) => key, {
      raw: (key: string) => key,
      has: () => true,
    }),
}));

const CODE = "#passkey-add-code";
let root: Root;

const press = (target: Element | null) =>
  act(async () => {
    (target as HTMLElement).click();
  });
const submit = () =>
  act(async () => {
    document
      .querySelector("#passkey-add-form")
      ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });

const ON: PasskeySettingsSnapshot = {
  available: true,
  paused: false,
  passkeys: [],
  recentSignIn: true,
  canConfirm: false,
  twoFactorEnabled: false,
};
const PHONE = {
  id: "p1",
  name: "Phone",
  createdAt: "2026-12-01T00:00:00Z",
  lastUsedAt: null,
};
const show = (initial: PasskeySettingsSnapshot) =>
  act(async () => root.render(createElement(PasskeysSettings, { initial })));
const addButton = () => document.querySelector('[data-testid="passkey-add"]');
const labelled = (label: string) =>
  document.querySelector(`button[aria-label="${label}"]`);
const manage = () => labelled("passkeys.manage: passkeys.title");

beforeEach(() => {
  vi.resetAllMocks();
  window.localStorage.clear();
  window.location.hash = "";
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
});

describe("PasskeysSettings", () => {
  beforeEach(async () => {
    await show(ON);
    await press(addButton());
  });

  it("shows the code field when two-factor was turned on meanwhile", async () => {
    addPasskey.mockResolvedValue({
      kind: "failed",
      code: "TWO_FACTOR_REQUIRED",
    });
    expect(document.querySelector(CODE)).toBeNull();
    await submit();
    expect(document.querySelector(CODE)).not.toBeNull();
  });

  it.each([
    { kind: "added", passkey: PHONE },
    { kind: "failed", code: "PASSKEY_EXISTS" },
  ])("notes that this device has one now ($kind)", async (result) => {
    addPasskey.mockResolvedValue(result);
    captainFetchJson.mockResolvedValue(ON);
    expect(isPasskeySettledOnDevice("u1")).toBe(false);
    await submit();
    expect(isPasskeySettledOnDevice("u1")).toBe(true);
  });

  it("does not note one after a cancelled try", async () => {
    addPasskey.mockResolvedValue({ kind: "cancelled" });
    await submit();
    expect(isPasskeySettledOnDevice("u1")).toBe(false);
  });

  it("hands the unused challenge to the next try", async () => {
    const unused = { options: {}, until: 1 };
    addPasskey.mockResolvedValue({ kind: "cancelled", unused });
    await submit();
    await submit();
    expect(addPasskey.mock.calls[0]?.[0].unused).toBeUndefined();
    expect(addPasskey.mock.calls[1]?.[0].unused).toBe(unused);
  });

  it("closes the form when passkeys were turned off meanwhile", async () => {
    addPasskey.mockResolvedValue({
      kind: "failed",
      code: "PASSKEY_UNAVAILABLE",
    });
    captainFetchJson.mockResolvedValue({
      ...ON,
      available: false,
      paused: true,
      passkeys: [PHONE],
    });
    await submit();
    expect(addButton()).toBeNull();
    expect(document.body.textContent).toContain("passkeys.paused");
  });
});

describe("the list of saved passkeys", () => {
  const SAVED = {
    ...ON,
    passkeys: [
      PHONE,
      { ...PHONE, id: "p2", name: "Laptop", lastUsedAt: "2026-12-20" },
      { ...PHONE, id: "p3", name: "Tablet", lastUsedAt: "2026-12-05" },
    ],
  };

  it("opens and closes, and says so to a screen reader", async () => {
    await show(SAVED);
    expect(document.body.textContent).toContain("passkeys.count");
    expect(document.body.textContent).not.toContain("Laptop");
    expect(manage()?.getAttribute("aria-expanded")).toBe("false");
    await press(manage());
    expect(document.body.textContent).toContain("Laptop");
    expect(addButton()).not.toBeNull();
    const close = labelled("passkeys.close: passkeys.title");
    expect(close?.getAttribute("aria-expanded")).toBe("true");
    await press(close);
    expect(document.body.textContent).not.toContain("Laptop");
  });

  // The passkey mails and the offer on Home link to #passkeys.
  it("is open when a link points to it", async () => {
    window.location.hash = "#passkeys";
    await show(SAVED);
    expect(document.body.textContent).toContain("Laptop");
    await press(labelled("passkeys.close: passkeys.title"));
    expect(document.body.textContent).not.toContain("Laptop");
  });

  it("opens after the first passkey was added", async () => {
    await show(ON);
    await press(addButton());
    addPasskey.mockResolvedValue({ kind: "added", passkey: PHONE });
    captainFetchJson.mockResolvedValue({ ...ON, passkeys: [PHONE] });
    await submit();
    expect(labelled("passkeys.edit: Phone")).not.toBeNull();
  });
});

describe("with a sign-in that is too old", () => {
  const OLD = {
    ...ON,
    recentSignIn: false,
    canConfirm: true,
    passkeys: [PHONE],
  };
  const TOO_OLD = { kind: "failed", code: "RECENT_SIGN_IN_REQUIRED" };
  const confirmButton = () =>
    document.querySelector('[data-testid="confirm-with-passkey"]');
  const byText = (label: string) =>
    [...document.querySelectorAll("button")].find(
      (el) => el.textContent === label,
    ) ?? null;
  const typeName = (value: string) =>
    act(async () => {
      const input =
        document.querySelector<HTMLInputElement>("#passkey-new-name");
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set?.call(input, value);
      input?.dispatchEvent(new Event("input", { bubbles: true }));
    });

  beforeEach(() => {
    confirmWithPasskey.mockResolvedValue({ kind: "confirmed" });
    captainFetchJson.mockResolvedValue(OLD);
  });

  it("asks first, then opens the form to add one", async () => {
    await show(OLD);
    await press(manage());
    await press(addButton());
    expect(document.querySelector("#passkey-new-name")).toBeNull();
    await press(confirmButton());
    expect(document.querySelector("#passkey-new-name")).not.toBeNull();
    expect(addPasskey).not.toHaveBeenCalled();
  });

  it("sends a filled in form again without typing it twice", async () => {
    await show({ ...OLD, recentSignIn: true });
    await press(manage());
    await press(addButton());
    await typeName("Kitchen tablet");
    addPasskey.mockResolvedValueOnce(TOO_OLD);
    addPasskey.mockResolvedValueOnce({ kind: "added", passkey: PHONE });
    await submit();
    expect(addPasskey).toHaveBeenCalledTimes(1);
    await press(confirmButton());
    expect(addPasskey).toHaveBeenCalledTimes(2);
    expect(addPasskey.mock.calls[1]?.[0]).toMatchObject({
      name: "Kitchen tablet",
    });
  });

  it("goes on to delete the passkey that was open", async () => {
    await show(OLD);
    await press(manage());
    await press(labelled("passkeys.edit: Phone"));
    await press(byText("passkeys.delete"));
    await press(confirmButton());
    expect(captainFetchJson).not.toHaveBeenCalled();
    await press(byText("passkeys.deleteConfirm"));
    expect(captainFetchJson).toHaveBeenCalledWith("/api/settings/passkeys/p1", {
      method: "DELETE",
      body: "{}",
    });
  });

  it("changes nothing when the person closes the question", async () => {
    await show(OLD);
    await press(manage());
    await press(addButton());
    confirmWithPasskey.mockResolvedValue({ kind: "cancelled" });
    await press(confirmButton());
    expect(document.querySelector("#passkey-new-name")).toBeNull();
    expect(addPasskey).not.toHaveBeenCalled();
  });
});

describe("PasskeysSettings while Ops has passkeys off", () => {
  const OFF = { ...ON, available: false, paused: true };

  it("keeps saved passkeys in reach and says why none can be added", async () => {
    await show({ ...OFF, passkeys: [PHONE] });
    expect(document.body.textContent).toContain("passkeys.paused");
    await press(manage());
    expect(document.body.textContent).toContain("Phone");
    expect(labelled("passkeys.edit: Phone")).not.toBeNull();
    expect(addButton()).toBeNull();
  });

  it("shows nothing to someone without one", async () => {
    await show(OFF);
    expect(document.querySelector("#passkeys")).toBeNull();
  });
});
