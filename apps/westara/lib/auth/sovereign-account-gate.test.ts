/**
 * Sovereign registration lockdown — NextAuth can never create a user on a
 * self-hosted install, even with REGISTRATION_ENABLED=true: magic links are
 * refused in the real signIn callback, no link is sent, and the adapter's
 * createUser throws. Password and passkey sign-in keep working. No DB, no network.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mode, state, dropUnprovenPassword, innerCreateUser } = vi.hoisted(
  () => ({
    mode: { sovereign: true },
    state: { registration: true },
    dropUnprovenPassword: vi.fn(async () => true),
    innerCreateUser: vi.fn(async (user: { email: string }) => ({
      id: "new-user",
      email: user.email,
      emailVerified: null,
    })),
  }),
);

vi.mock("server-only", () => ({}));
vi.mock("@/lib/deployment/mode", () => ({
  isSovereign: () => mode.sovereign,
  isSaaS: () => !mode.sovereign,
  getDeploymentMode: () => (mode.sovereign ? "sovereign" : "saas"),
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: () => undefined,
    set: () => undefined,
    delete: () => undefined,
  }),
}));
vi.mock("@/lib/db/auth-db", () => ({ getAuthDb: () => ({}) }));
vi.mock("@auth/drizzle-adapter", () => ({
  DrizzleAdapter: () => ({ createUser: innerCreateUser }),
}));
vi.mock("@/lib/db", async (original) => ({
  ...(await original<typeof import("@/lib/db")>()),
  withServiceDb: async () => null,
}));
vi.mock("@/lib/ops/platform-policy", async (original) => ({
  ...(await original<typeof import("@/lib/ops/platform-policy")>()),
  policyRegistrationEnabled: () => state.registration,
}));
vi.mock("@/lib/ops/platform-runtime-settings", async (original) => ({
  ...(await original<typeof import("@/lib/ops/platform-runtime-settings")>()),
  withPlatformPolicy: async (fn: () => boolean) => fn(),
}));
vi.mock("@/lib/household/invites", async (original) => ({
  ...(await original<typeof import("@/lib/household/invites")>()),
  getInvitePreviewByToken: async () => null,
}));
vi.mock("@/lib/auth/email-link-account", async (original) => ({
  ...(await original<typeof import("@/lib/auth/email-link-account")>()),
  dropUnprovenPassword,
}));

const { getAuthOptions } = await import("@/lib/auth/config");
const { runAuthRequestContext } = await import(
  "@/lib/auth/auth-request-context"
);
const { resolveRegistrationEnabled } = await import(
  "@/lib/deployment/registration"
);
const {
  SOVEREIGN_ACCOUNT_CREATION_BLOCKED,
  sovereignBlocksAuthProvider,
  wrapAuthAdapterSovereignCreateUser,
} = await import("@/lib/auth/sovereign-account-gate");

const EMAIL = "stranger@example.com";

function signInWith(provider: string, verificationRequest = false) {
  const signIn = getAuthOptions().callbacks?.signIn;
  if (!signIn) throw new Error("signIn callback missing");
  return runAuthRequestContext(
    undefined,
    () =>
      signIn({
        user: { id: EMAIL, email: EMAIL },
        account: {
          provider,
          type: provider === "credentials" ? "credentials" : "email",
          providerAccountId: EMAIL,
        },
        ...(verificationRequest ? { email: { verificationRequest } } : {}),
      } as Parameters<typeof signIn>[0]),
    { callbackPath: "/bridge", signup: null },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mode.sovereign = true;
  state.registration = true;
});

describe("sovereign registration lockdown — NextAuth", () => {
  it("registration resolves closed whatever REGISTRATION_ENABLED says", async () => {
    await expect(resolveRegistrationEnabled()).resolves.toBe(false);
    mode.sovereign = false;
    await expect(resolveRegistrationEnabled()).resolves.toBe(true);
  });

  it("refuses a magic-link request and an opened link before any lookup", async () => {
    await expect(signInWith("email", true)).resolves.toBe(false);
    await expect(signInWith("email")).resolves.toBe(false);
    expect(dropUnprovenPassword).not.toHaveBeenCalled();
  });

  it("never sends a magic link", async () => {
    const provider = getAuthOptions().providers.find((p) => p.id === "email");
    const send = (
      provider as unknown as {
        options: {
          sendVerificationRequest: (p: {
            identifier: string;
            url: string;
          }) => Promise<void>;
        };
      }
    ).options.sendVerificationRequest;
    await expect(
      send({ identifier: EMAIL, url: "https://westara.example/api/auth" }),
    ).rejects.toThrow(/not available/);
  });

  it("the adapter cannot create a user", async () => {
    const createUser = getAuthOptions().adapter?.createUser;
    if (!createUser) throw new Error("createUser missing");
    await expect(
      createUser({ id: "x", email: EMAIL, emailVerified: null }),
    ).rejects.toThrow(SOVEREIGN_ACCOUNT_CREATION_BLOCKED);
    expect(innerCreateUser).not.toHaveBeenCalled();
  });

  it("keeps password and passkey and blocks every other provider", () => {
    expect(sovereignBlocksAuthProvider("credentials")).toBe(false);
    expect(sovereignBlocksAuthProvider("passkey")).toBe(false);
    for (const provider of ["email", "google", "apple", undefined]) {
      expect(sovereignBlocksAuthProvider(provider)).toBe(true);
    }
  });

  it("SaaS: blocks nothing and the adapter still creates users", async () => {
    mode.sovereign = false;
    for (const provider of ["credentials", "email", "google", "apple"]) {
      expect(sovereignBlocksAuthProvider(provider)).toBe(false);
    }
    const wrapped = wrapAuthAdapterSovereignCreateUser({
      createUser: innerCreateUser,
    } as never);
    await expect(
      wrapped.createUser?.({ id: "x", email: EMAIL, emailVerified: null }),
    ).resolves.toMatchObject({ id: "new-user" });
  });
});
