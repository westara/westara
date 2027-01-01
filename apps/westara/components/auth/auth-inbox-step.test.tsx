/**
 * @vitest-environment happy-dom
 */
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { useSession, getSession } = vi.hoisted(() => ({
  useSession: vi.fn(),
  getSession: vi.fn(),
}));

vi.mock("next-auth/react", () => ({ useSession, getSession }));
vi.mock("@/components/auth/auth-stage-font", () => ({
  authStageDisplayFont: { variable: "" },
}));
vi.mock("@/components/auth/auth-email-code-field", () => ({
  AuthEmailCodeField: () => <input id="auth-email-code" />,
}));
vi.mock("@/components/auth/turnstile-field", () => ({
  TurnstileField: () => null,
}));

import { AuthInboxOnCard } from "@/components/auth/auth-inbox-step";
import type { EmailLinkApi } from "@/hooks/use-email-link";
import en from "@/messages/en.json";

const TARGET = "/bridge";
const assign = vi.fn();
const originalLocation = Object.getOwnPropertyDescriptor(window, "location");
let root: Root;
let host: HTMLDivElement;

const link = {
  sent: { email: "mia@example.com", callbackUrl: TARGET },
  sending: false,
  resendSeconds: 30,
  restart: vi.fn(),
  send: vi.fn(),
  turnstile: { enabled: false },
} as unknown as EmailLinkApi;

function render() {
  act(() =>
    root.render(
      <NextIntlClientProvider
        locale="en"
        timeZone="Europe/Berlin"
        messages={en}
      >
        <AuthInboxOnCard link={link} />
      </NextIntlClientProvider>,
    ),
  );
}

async function focusTab() {
  await act(async () => {
    window.dispatchEvent(new Event("focus"));
    await Promise.resolve();
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  const real = window.location;
  Object.defineProperty(window, "location", {
    configurable: true,
    value: {
      assign,
      reload: vi.fn(),
      href: real.href,
      origin: real.origin,
    },
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  if (originalLocation) {
    Object.defineProperty(window, "location", originalLocation);
  }
});

describe("code screen after a sent link", () => {
  it("stays put for a session without a real user", async () => {
    useSession.mockReturnValue({
      status: "authenticated",
      data: { user: { id: "" } },
    });
    getSession.mockResolvedValue({ user: { id: "" } });
    render();
    await focusTab();

    expect(host.querySelector("#auth-email-code")).not.toBeNull();
    expect(assign).not.toHaveBeenCalled();
  });

  it("moves on for a signed-in user", () => {
    useSession.mockReturnValue({
      status: "authenticated",
      data: { user: { id: "user-1" } },
    });
    render();

    expect(assign).toHaveBeenCalledWith(TARGET);
  });

  it("moves on when another tab signed in (focus check)", async () => {
    useSession.mockReturnValue({ status: "unauthenticated", data: null });
    getSession.mockResolvedValue({ user: { id: "user-1" } });
    render();
    await focusTab();

    expect(assign).toHaveBeenCalledWith(TARGET);
  });
});
