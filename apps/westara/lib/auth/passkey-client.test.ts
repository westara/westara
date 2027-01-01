import { beforeEach, describe, expect, it, vi } from "vitest";

const startAuthentication = vi.hoisted(() => vi.fn());
const startRegistration = vi.hoisted(() => vi.fn());
const signInWithPasskeyToken = vi.hoisted(() => vi.fn());
const captainFetchJson = vi.hoisted(() => vi.fn());

vi.mock("@simplewebauthn/browser", () => ({
  browserSupportsWebAuthnAutofill: async () => true,
  startAuthentication,
  startRegistration,
  WebAuthnAbortService: { cancelCeremony: vi.fn() },
}));
vi.mock("@/lib/auth/auth-credentials-signin-client", () => ({
  signInWithPasskeyToken,
}));
vi.mock("@/lib/api/captain-fetch-shared", async (original) => ({
  ...(await original<typeof import("@/lib/api/captain-fetch-shared")>()),
  captainFetchJson,
}));

const { addPasskey, confirmWithPasskey, signInWithPasskey } = await import(
  "@/lib/auth/passkey-client"
);
const { CaptainFetchError } = await import("@/lib/api/captain-fetch-shared");

const named = (name: string) => Object.assign(new Error(name), { name });
const start = (signal?: AbortSignal) =>
  signInWithPasskey({ autofill: true, callbackUrl: "/bridge", signal });

beforeEach(() => {
  vi.resetAllMocks();
  captainFetchJson.mockImplementation(async (path: string) =>
    path.endsWith("/verify") ? { token: "t" } : { options: {}, passkey: {} },
  );
  startAuthentication.mockResolvedValue({ id: "a" });
  signInWithPasskeyToken.mockResolvedValue({ ok: true });
});

describe("signInWithPasskey", () => {
  it("does not open the device once the wait was stopped", async () => {
    const wait = new AbortController();
    captainFetchJson.mockImplementation(async () => {
      wait.abort();
      return { options: {} };
    });
    expect(await start(wait.signal)).toEqual({ kind: "cancelled" });
    expect(startAuthentication).not.toHaveBeenCalled();
  });

  it("stays quiet when the person closes the device window", async () => {
    for (const name of ["AbortError", "NotAllowedError"]) {
      const wrapped = new Error("wrapped", { cause: named(name) });
      startAuthentication.mockRejectedValueOnce(wrapped);
      expect(await start()).toEqual({ kind: "cancelled" });
      startAuthentication.mockRejectedValueOnce(named(name));
      expect(await start()).toEqual({ kind: "cancelled" });
    }
  });

  it("reports a refused sign-in", async () => {
    signInWithPasskeyToken.mockResolvedValue({
      ok: false,
      errorCode: "CredentialsSignin",
    });
    expect(await start()).toEqual({
      kind: "failed",
      code: "CredentialsSignin",
    });
    startAuthentication.mockRejectedValue(new Error("odd"));
    expect(await start()).toEqual({ kind: "failed", code: "FAILED" });
  });
});

describe("confirmWithPasskey", () => {
  const confirm = (signal = new AbortController().signal) =>
    confirmWithPasskey(signal);

  it("asks the own passkeys and never signs in", async () => {
    expect(await confirm()).toEqual({ kind: "confirmed" });
    expect(captainFetchJson.mock.calls.map(([path]) => path)).toEqual([
      "/api/settings/passkeys/confirm/options",
      "/api/settings/passkeys/confirm",
    ]);
    expect(signInWithPasskeyToken).not.toHaveBeenCalled();
  });

  it("stays quiet when the person closes the device window", async () => {
    startAuthentication.mockRejectedValueOnce(named("NotAllowedError"));
    expect(await confirm()).toEqual({ kind: "cancelled" });
    startAuthentication.mockRejectedValueOnce(named("SecurityError"));
    expect(await confirm()).toEqual({ kind: "failed", reason: "refused" });
  });

  it("opens no device window for a dialog that is gone", async () => {
    const dialog = new AbortController();
    captainFetchJson.mockImplementation(async () => {
      dialog.abort();
      return { options: {} };
    });
    expect(await confirm(dialog.signal)).toEqual({ kind: "cancelled" });
    expect(startAuthentication).not.toHaveBeenCalled();
  });

  it.each([
    [400, { kind: "failed", reason: "refused" }],
    [401, { kind: "unavailable" }],
    [404, { kind: "unavailable" }],
    [429, { kind: "failed", reason: "rate-limited" }],
    [500, { kind: "failed", reason: "no-answer" }],
  ])("tells the reasons apart (%s)", async (status, result) => {
    captainFetchJson.mockRejectedValue(new CaptainFetchError("x", { status }));
    expect(await confirm()).toEqual(result);
  });

  it("notices a lost connection", async () => {
    captainFetchJson.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await confirm()).toEqual({ kind: "failed", reason: "no-answer" });
  });
});

describe("addPasskey", () => {
  it("says when this device already has one", async () => {
    startRegistration.mockRejectedValue(named("InvalidStateError"));
    expect(await addPasskey({ name: "", proof: {} })).toMatchObject({
      kind: "failed",
      code: "PASSKEY_EXISTS",
    });
  });

  const asked = () =>
    captainFetchJson.mock.calls.filter(([path]) => path.endsWith("/options"))
      .length;

  it("does not ask for a second code after a closed device window", async () => {
    startRegistration.mockRejectedValueOnce(named("NotAllowedError"));
    startRegistration.mockResolvedValue({ id: "a" });
    const proof = { totpCode: "one-time", recovery: true };
    const closed = await addPasskey({ name: "", proof });
    expect(closed.kind).toBe("cancelled");
    const again = await addPasskey({ name: "", proof, unused: closed.unused });
    expect(again.kind).toBe("added");
    expect(asked()).toBe(1);
  });

  it("asks again once the challenge is spent or too old", async () => {
    startRegistration.mockResolvedValue({ id: "a" });
    captainFetchJson.mockImplementation(async (path: string) => {
      if (path.endsWith("/options")) return { options: {} };
      throw new Error("refused");
    });
    const refused = await addPasskey({ name: "", proof: {} });
    expect(refused).toEqual({ kind: "failed", code: "FAILED" });
    const old = { options: {} as never, until: Date.now() - 1 };
    await addPasskey({ name: "", proof: {}, unused: old });
    expect(asked()).toBe(2);
  });
});
