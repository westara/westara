/**
 * @vitest-environment happy-dom
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SecuritySettings } from "@/components/captain/settings/security-settings";
import { deviceLabelFromUserAgent } from "@/lib/auth/captain-session-shared";
import en from "@/messages/en.json";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const deployment = vi.hoisted(() => ({ mode: "saas", passkeysEnabled: true }));
vi.mock("@/hooks/use-deployment", () => ({ useDeployment: () => deployment }));
vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: { user: { id: "u1" } }, status: "authenticated" }),
  signIn: vi.fn(),
}));
const device = vi.hoisted(() => ({ confirm: vi.fn(), oauth: vi.fn() }));
vi.mock("@/lib/auth/passkey-client", async (original) => ({
  ...(await original<typeof import("@/lib/auth/passkey-client")>()),
  confirmWithPasskey: device.confirm,
  cancelPasskeyPrompt: vi.fn(),
}));
vi.mock("@/lib/auth/auth-oauth-signin-client", async (original) => ({
  ...(await original<typeof import("@/lib/auth/auth-oauth-signin-client")>()),
  signInWithOauth: device.oauth,
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/settings/security",
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/hooks/use-format-locale", () => ({ useFormatLocale: () => "en" }));
const supported = vi.hoisted(() => ({ value: true as boolean | null }));
vi.mock("@/hooks/use-passkeys-supported", () => ({
  usePasskeysSupported: () => supported.value,
}));

type Props = ComponentProps<typeof SecuritySettings>;
const copy = en.profile;
const PHONE = {
  id: "p1",
  name: "Phone",
  createdAt: "2026-12-01T00:00:00Z",
  lastUsedAt: "2026-12-20T00:00:00Z",
};
const passkeys: Props["passkeys"] = {
  available: true,
  paused: false,
  passkeys: [],
  recentSignIn: true,
  canConfirm: false,
  twoFactorEnabled: false,
};
const TWO_FACTOR_OFF = {
  entitled: true,
  status: "disabled",
  unusedRecoveryCodes: 0,
} as Props["twoFactor"];

let root: Root;
let accounts: { provider: string; providerAccountId: string }[];
let oauth: { googleEnabled: boolean; appleEnabled: boolean };
let sessions: unknown[] | null;
/** Changes the server refuses once because the sign-in is too old. */
let refuse: string[];
let sent: [string, unknown][];

const text = (selector = "body") =>
  document.querySelector(selector)?.textContent ?? "";
const button = (label: string) =>
  [...document.querySelectorAll("button")].find(
    (el) => (el.getAttribute("aria-label") ?? el.textContent) === label,
  );
/** Names in the first group, top to bottom. */
const ways = () =>
  [...document.querySelectorAll("#security-sign-in .profile-settings-row")].map(
    (row) => row.querySelector("p")?.textContent,
  );

async function show({
  profile = {},
  ...props
}: Partial<Omit<Props, "initial">> & { profile?: object } = {}) {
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
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <SecuritySettings
            initial={
              {
                email: "ada@example.com",
                emailVerified: "2026-11-12T00:00:00Z",
                hasPassword: false,
                ...profile,
              } as unknown as Props["initial"]
            }
            twoFactor={TWO_FACTOR_OFF}
            passkeys={passkeys}
            emailChange={{
              byLink: true,
              pendingEmail: null,
              recentSignIn: true,
            }}
            {...props}
          />
        </QueryClientProvider>
      </NextIntlClientProvider>,
    ),
  );
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

beforeEach(() => {
  Object.assign(deployment, { mode: "saas", passkeysEnabled: true });
  supported.value = true;
  accounts = [];
  oauth = { googleEnabled: true, appleEnabled: true };
  sessions = [];
  refuse = [];
  sent = [];
  device.confirm.mockReset().mockResolvedValue({ kind: "confirmed" });
  device.oauth.mockReset().mockResolvedValue({ ok: true });
  window.location.hash = "";
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method && init.method !== "GET") {
        sent.push([url, JSON.parse(String(init.body ?? "{}"))]);
        if (refuse.includes(url)) {
          refuse = refuse.filter((path) => path !== url);
          return new Response(
            JSON.stringify({ error: "x", code: "RECENT_SIGN_IN_REQUIRED" }),
            {
              status: 403,
              headers: { "Content-Type": "application/json" },
            },
          );
        }
      }
      const failed = url.includes("/sessions") && sessions === null;
      return new Response(
        JSON.stringify(
          failed
            ? { error: "x" }
            : url.includes("/sessions")
              ? { ok: true, sessions }
              : { ok: true, accounts, ...oauth },
        ),
        {
          status: failed ? 500 : 200,
          headers: { "Content-Type": "application/json" },
        },
      );
    }),
  );
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("ways to sign in", () => {
  it("lists every way once, each with its state", async () => {
    accounts = [{ provider: "google", providerAccountId: "1" }];
    await show({
      profile: { hasPassword: true },
      passkeys: { ...passkeys, passkeys: [PHONE] },
    });
    expect(ways()).toEqual([
      "Email",
      "Passkeys",
      "Google",
      "Apple",
      "Password",
    ]);
    const group = text("#security-sign-in");
    expect(group).toContain("ada@example.com");
    expect(group).toContain(copy.identity.emailVerified);
    expect(group).toContain("1 passkey · Last used");
    expect(group).toContain(copy.connectedAccounts.connected);
    expect(group).toContain(copy.connectedAccounts.notConnected);
    expect(group).toContain(copy.security.passwordSet);
    expect(button("Remove: Google")).toBeDefined();
    expect(button("Add: Apple")).toBeDefined();
    expect(button("Change: Password")).toBeDefined();
  });

  it("with only an email, each other way can be added", async () => {
    await show({ profile: { emailVerified: null } });
    expect(text("#security-sign-in")).toContain(copy.identity.emailUnverified);
    expect(text("#passkeys")).toContain(copy.passkeys.none);
    expect(button("Add: Passkeys")).toBeDefined();
    expect(text("#security-sign-in")).toContain(copy.password.optional);
    await act(async () => button("Add: Password")?.click());
    expect(document.querySelector("#profile-new-password")).not.toBeNull();
  });

  it("leaves out Google and Apple where they are not set up", async () => {
    oauth = { googleEnabled: false, appleEnabled: false };
    await show();
    expect(ways()).toEqual(["Email", "Passkeys", "Password"]);
  });

  it("says why no passkey can be made in this browser", async () => {
    supported.value = false;
    await show();
    expect(text("#passkeys")).toContain(copy.passkeys.unsupported);
    expect(button("Add: Passkeys")).toBeUndefined();
  });

  it("self-hosted without passkeys shows email and password", async () => {
    Object.assign(deployment, { mode: "sovereign", passkeysEnabled: false });
    oauth = { googleEnabled: false, appleEnabled: false };
    await show({ passkeys: { ...passkeys, available: false } });
    expect(ways()).toEqual(["Email", "Password"]);
    expect(text("#security-sign-in")).toContain(copy.security.passwordMissing);
  });
});

describe("with a sign-in that is too old and a passkey", () => {
  const OLD = {
    passkeys: {
      ...passkeys,
      recentSignIn: false,
      canConfirm: true,
      passkeys: [PHONE],
    },
    emailChange: { byLink: true, pendingEmail: null, recentSignIn: false },
  };
  const press = (label: string) =>
    act(async () => {
      const found = button(label);
      if (!found) throw new Error(`no ${label}: ${text()}`);
      found.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  const type = (selector: string, value: string) =>
    act(async () => {
      const input = document.querySelector<HTMLInputElement>(selector);
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set?.call(input, value);
      input?.dispatchEvent(new Event("input", { bubbles: true }));
    });

  it("opens the first password only after the confirmation", async () => {
    await show(OLD);
    await press("Add: Password");
    expect(text()).toContain(copy.passkeys.confirmTitle);
    expect(document.querySelector("#profile-new-password")).toBeNull();
    await press(copy.passkeys.confirmAction);
    expect(document.querySelector("#profile-new-password")).not.toBeNull();
    expect(sent).toEqual([]);
  });

  it("sends a filled in password again after a late refusal", async () => {
    const PASSWORD = "a-long-new-password";
    refuse = ["/api/settings/password"];
    await show({
      ...OLD,
      emailChange: { ...OLD.emailChange, recentSignIn: true },
    });
    await press("Add: Password");
    await type("#profile-new-password", PASSWORD);
    await type("#profile-confirm-password", PASSWORD);
    await press(copy.password.set);
    expect(text()).toContain(copy.passkeys.confirmTitle);
    expect(sent).toHaveLength(1);
    await press(copy.passkeys.confirmAction);
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual(sent[0]);
    expect(sent[1]?.[1]).toMatchObject({ newPassword: PASSWORD });
  });

  it("goes on to the account that was chosen", async () => {
    const LINK = "/api/settings/connected-accounts/link";
    refuse = [LINK];
    await show(OLD);
    await press("Add: Apple");
    expect(device.oauth).not.toHaveBeenCalled();
    await press(copy.passkeys.confirmAction);
    expect(sent).toEqual([
      [LINK, { provider: "apple" }],
      [LINK, { provider: "apple" }],
    ]);
    expect(device.oauth).toHaveBeenCalledWith({
      provider: "apple",
      callbackUrl: "/settings/security",
    });
  });
});

describe("two-factor", () => {
  it("is a plain offer while off, without a warning", async () => {
    await show();
    const group = document.querySelector("#profile-two-factor");
    expect(group?.textContent).toContain(copy.twoFactor.off);
    expect(group?.querySelector('[class*="amber"], [role="alert"]')).toBeNull();
    expect(button("Enable: Authenticator app")).toBeDefined();
    expect(group?.textContent).not.toContain(copy.twoFactor.recoveryCodes);
  });

  it("shows the recovery codes that are left while on", async () => {
    await show({
      twoFactor: {
        ...TWO_FACTOR_OFF,
        status: "enabled",
        unusedRecoveryCodes: 7,
      } as Props["twoFactor"],
    });
    const group = text("#profile-two-factor");
    expect(group).toContain(copy.twoFactor.description);
    expect(group).toContain("7 unused");
    expect(button("Disable: Authenticator app")).toBeDefined();
    expect(button(copy.twoFactor.newCodes)).toBeDefined();
  });

  it("offers no button to an account that cannot have it", async () => {
    await show({ twoFactor: { ...TWO_FACTOR_OFF, entitled: false } });
    expect(text("#profile-two-factor")).toContain(copy.twoFactor.unavailable);
    expect(button("Enable: Authenticator app")).toBeUndefined();
  });
});

describe("active sessions", () => {
  const session = {
    city: "Zurich",
    country: "CH",
    createdAt: "2026-12-30T08:12:00Z",
    lastSeenAt: "2026-12-30T10:40:00Z",
  };

  it("signs out any device but this one", async () => {
    sessions = [
      { ...session, id: "1", deviceLabel: "Chrome · macOS", current: true },
      { ...session, id: "2", deviceLabel: "Safari · iOS", current: false },
    ];
    await show();
    expect(text("#active-sessions")).toContain(copy.sessions.thisDevice);
    expect(button("Sign out: Safari · iOS")).toBeDefined();
    expect(button("Sign out: Chrome · macOS")).toBeUndefined();
    expect(button(copy.sessions.revokeOthers)).toBeDefined();
  });

  it.each([
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 26_1) Version/26 Safari/604", true],
    ["Mozilla/5.0 (iPad; CPU OS 26_1) Version/26 Safari/604", true],
    ["Mozilla/5.0 (Linux; Android 16) Chrome/140 Mobile Safari/537", true],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 15_1) Safari/605", false],
    ["Mozilla/5.0 (Windows NT 10.0) Chrome/140 Safari/537", false],
  ])("shows a phone only for a phone or tablet: %s", async (agent, phone) => {
    const deviceLabel = deviceLabelFromUserAgent(agent);
    sessions = [{ ...session, id: "1", deviceLabel, current: true }];
    await show();
    const icon = document.querySelector("#active-sessions .lucide-smartphone");
    expect(icon !== null).toBe(phone);
  });

  it("says when the list could not be loaded", async () => {
    sessions = null;
    await show();
    expect(button(copy.sessions.revokeOthers)).toBeUndefined();
    expect(text("#active-sessions").length).toBeGreaterThan(
      copy.sessions.title.length,
    );
  });
});
