import { beforeEach, describe, expect, it, vi } from "vitest";

import { DomainError } from "@/lib/api/domain-error-shared";

const mocks = vi.hoisted(() => ({
  getApiUserId: vi.fn(),
  getSession: vi.fn(),
  startPasskeyRegistration: vi.fn(),
  finishPasskeyRegistration: vi.fn(),
  renamePasskey: vi.fn(),
  removePasskey: vi.fn(),
  schedulePasskeyNotice: vi.fn(),
  consumePasskeyChange: vi.fn(),
  requirePasskeyHost: vi.fn(),
  getPasskeySettings: vi.fn(),
  getPasskeyOffer: vi.fn(),
  dismissWhatsNewRelease: vi.fn(),
  assertCaptainTwoFactorProof: vi.fn(),
  recordCaptainTwoFactorAttempt: vi.fn(),
  assertWithinCaptainTwoFactorRateLimit: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: "k".repeat(43) }) }),
}));
vi.mock("@/lib/auth/session", () => ({
  getApiUserId: mocks.getApiUserId,
  getSession: mocks.getSession,
}));
vi.mock("@/lib/auth/passkeys", () => ({
  startPasskeyRegistration: mocks.startPasskeyRegistration,
  finishPasskeyRegistration: mocks.finishPasskeyRegistration,
  renamePasskey: mocks.renamePasskey,
  removePasskey: mocks.removePasskey,
}));
// A cookie is always there in this file. What a grant is worth, and to whom, is
// in `passkey-confirm.test.ts`.
vi.mock("@/lib/auth/passkey-switch", () => ({
  resolvePasskeysEnabled: async () => true,
}));
vi.mock("@/lib/auth/passkey-challenge", async (original) => ({
  ...(await original<typeof import("@/lib/auth/passkey-challenge")>()),
  holdsPasskeyConfirmGrant: async () => false,
  spendPasskeyConfirmGrant: async () => false,
}));
vi.mock("@/lib/auth/passkey-notice", () => ({
  schedulePasskeyNotice: mocks.schedulePasskeyNotice,
}));
vi.mock("@/lib/auth/passkey-settings", () => ({
  PASSKEY_OFFER_NOTICE_ID: "passkey-offer",
  consumePasskeyChange: mocks.consumePasskeyChange,
  requirePasskeyHost: mocks.requirePasskeyHost,
  getPasskeySettings: mocks.getPasskeySettings,
  getPasskeyOffer: mocks.getPasskeyOffer,
}));
vi.mock("@/lib/captain/whats-new/whats-new-service", () => ({
  dismissWhatsNewRelease: mocks.dismissWhatsNewRelease,
}));
vi.mock("@/lib/auth/two-factor", async () => {
  const { DomainError } = await import("@/lib/api/domain-error-shared");
  class CaptainTwoFactorProofError extends DomainError {}
  return {
    CaptainTwoFactorProofError,
    assertCaptainTwoFactorProof: mocks.assertCaptainTwoFactorProof,
  };
});
vi.mock("@/lib/auth/two-factor-throttle", () => {
  class CaptainTwoFactorRateLimitError extends Error {}
  return {
    CaptainTwoFactorRateLimitError,
    assertWithinCaptainTwoFactorRateLimit:
      mocks.assertWithinCaptainTwoFactorRateLimit,
    recordCaptainTwoFactorAttempt: mocks.recordCaptainTwoFactorAttempt,
  };
});

const { CaptainTwoFactorProofError } = await import("@/lib/auth/two-factor");
const { CaptainTwoFactorRateLimitError } = await import(
  "@/lib/auth/two-factor-throttle"
);
const list = await import("@/app/api/settings/passkeys/route");
const options = await import("@/app/api/settings/passkeys/options/route");
const one = await import("@/app/api/settings/passkeys/[id]/route");
const offer = await import("@/app/api/settings/passkeys/offer/route");

const USER = "11111111-1111-4111-8111-111111111111";
const PASSKEY = "22222222-2222-4222-8222-222222222222";
const RP = { id: "app.example.com", origin: "https://app.example.com" };
const RESPONSE = {
  id: "abc",
  rawId: "abc",
  type: "public-key",
  response: { clientDataJSON: "e30", attestationObject: "oA" },
};

const request = (method: string, body?: unknown) =>
  new Request("https://app.example.com/api/settings/passkeys", {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const at = (id: string) => ({ params: Promise.resolve({ id }) });
const askOptions = (body: unknown = {}) => options.POST(request("POST", body));
const add = (body: unknown) => list.POST(request("POST", body));
const rename = (body: unknown, id = PASSKEY) =>
  one.PATCH(request("PATCH", body), at(id));
const remove = (body: unknown = {}, id = PASSKEY) =>
  one.DELETE(request("DELETE", body), at(id));

async function expectError(res: Response, status: number, code: string) {
  expect(res.status).toBe(status);
  expect(await res.json()).toMatchObject({ code });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getApiUserId.mockResolvedValue(USER);
  mocks.getSession.mockResolvedValue({ signInAt: Date.now() - 60_000 });
  mocks.requirePasskeyHost.mockResolvedValue(RP);
  mocks.startPasskeyRegistration.mockResolvedValue({ challenge: "c" });
  mocks.finishPasskeyRegistration.mockImplementation(
    async ({ name }: { name: string }) => ({ id: PASSKEY, name }),
  );
  mocks.renamePasskey.mockResolvedValue(true);
  mocks.removePasskey.mockResolvedValue("Phone");
});

describe("passkey settings routes", () => {
  it("are closed without a session", async () => {
    mocks.getApiUserId.mockResolvedValue(null);
    for (const res of [
      await list.GET(request("GET")),
      await add({ response: RESPONSE }),
      await askOptions(),
      await rename({ name: "Desk" }),
      await remove(),
      await offer.GET(request("GET")),
      await offer.DELETE(request("DELETE")),
    ]) {
      expect(res.status).toBe(401);
    }
    expect(mocks.finishPasskeyRegistration).not.toHaveBeenCalled();
    expect(mocks.removePasskey).not.toHaveBeenCalled();
  });

  it("rename and remove, but do not add, while Ops has passkeys off", async () => {
    mocks.requirePasskeyHost.mockRejectedValue(
      new DomainError("PASSKEY_UNAVAILABLE"),
    );
    await expectError(await askOptions(), 404, "PASSKEY_UNAVAILABLE");
    await expectError(
      await add({ response: RESPONSE }),
      404,
      "PASSKEY_UNAVAILABLE",
    );
    expect(mocks.finishPasskeyRegistration).not.toHaveBeenCalled();
    expect((await rename({ name: "Desk" })).status).toBe(200);
    expect((await remove()).status).toBe(200);
    expect(mocks.removePasskey).toHaveBeenCalledOnce();
  });

  describe("adding and removing", () => {
    it("take a sign-in from the last 15 minutes", async () => {
      for (const signInAt of [Date.now() - 16 * 60_000, undefined]) {
        mocks.getSession.mockResolvedValue({ signInAt });
        await expectError(await askOptions(), 403, "RECENT_SIGN_IN_REQUIRED");
        await expectError(await remove(), 403, "RECENT_SIGN_IN_REQUIRED");
      }
      expect(mocks.startPasskeyRegistration).not.toHaveBeenCalled();
      expect(mocks.removePasskey).not.toHaveBeenCalled();
    });

    it("take the authenticator code when two-factor is on", async () => {
      mocks.assertCaptainTwoFactorProof.mockRejectedValue(
        new CaptainTwoFactorProofError("INVALID_TWO_FACTOR"),
      );
      const wrong = { totpCode: "000000" };
      await expectError(await askOptions(wrong), 401, "INVALID_TWO_FACTOR");
      await expectError(await remove(wrong), 401, "INVALID_TWO_FACTOR");
      expect(mocks.startPasskeyRegistration).not.toHaveBeenCalled();
      expect(mocks.removePasskey).not.toHaveBeenCalled();
      // Wrong codes count, so nobody can try them all.
      expect(mocks.recordCaptainTwoFactorAttempt).toHaveBeenCalledTimes(2);
      expect(mocks.assertCaptainTwoFactorProof).toHaveBeenCalledWith({
        userId: USER,
        code: "000000",
        recovery: undefined,
      });
    });

    it("stop at both limits", async () => {
      mocks.assertWithinCaptainTwoFactorRateLimit.mockRejectedValue(
        new CaptainTwoFactorRateLimitError(1 as never),
      );
      await expectError(await remove(), 429, "RATE_LIMITED");
      mocks.consumePasskeyChange.mockRejectedValue(
        new DomainError("RATE_LIMITED"),
      );
      for (const res of [
        await askOptions(),
        await add({ response: RESPONSE }),
        await rename({ name: "Desk" }),
        await remove(),
      ]) {
        await expectError(res, 429, "RATE_LIMITED");
      }
      expect(mocks.finishPasskeyRegistration).not.toHaveBeenCalled();
      expect(mocks.removePasskey).not.toHaveBeenCalled();
    });
  });

  it("stores a new passkey and tells the owner by email", async () => {
    const res = await add({ name: "  My  phone ", response: RESPONSE });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ passkey: { name: "My phone" } });
    expect(mocks.schedulePasskeyNotice).toHaveBeenCalledWith({
      userId: USER,
      kind: "added",
      name: "My phone",
    });
  });

  it("sends no email when the passkey is refused", async () => {
    mocks.finishPasskeyRegistration.mockRejectedValue(
      new DomainError("PASSKEY_INVALID"),
    );
    await expectError(
      await add({ response: RESPONSE }),
      400,
      "PASSKEY_INVALID",
    );
    await expectError(await add({ response: {} }), 400, "PASSKEY_INVALID");
    expect(mocks.schedulePasskeyNotice).not.toHaveBeenCalled();
  });

  it("removes one and tells the owner by email", async () => {
    expect((await remove()).status).toBe(200);
    expect(mocks.removePasskey).toHaveBeenCalledWith({
      userId: USER,
      passkeyId: PASSKEY,
    });
    expect(mocks.schedulePasskeyNotice).toHaveBeenCalledWith({
      userId: USER,
      kind: "removed",
      name: "Phone",
    });
  });

  it("answers the same for a missing and a foreign passkey", async () => {
    mocks.removePasskey.mockResolvedValue(null);
    mocks.renamePasskey.mockResolvedValue(false);
    for (const res of [
      await remove(),
      await remove({}, "not-an-id"),
      await rename({ name: "Desk" }),
    ]) {
      await expectError(res, 404, "PASSKEY_NOT_FOUND");
    }
    expect(mocks.schedulePasskeyNotice).not.toHaveBeenCalled();
  });

  it("renames without a fresh sign-in, but not to nothing", async () => {
    mocks.getSession.mockResolvedValue({ signInAt: 0 });
    expect((await rename({ name: " Desk " })).status).toBe(200);
    expect(mocks.renamePasskey).toHaveBeenCalledWith({
      userId: USER,
      passkeyId: PASSKEY,
      name: "Desk",
    });
    for (const name of ["  ", "x".repeat(61)]) {
      expect((await rename({ name })).status).toBe(400);
    }
  });

  it("keeps a no to the offer for good", async () => {
    mocks.getPasskeyOffer.mockResolvedValue({
      show: true,
      later: false,
      anotherDevice: false,
    });
    const shown = await offer.GET(request("GET"));
    expect(await shown.json()).toMatchObject({ show: true });
    expect((await offer.DELETE(request("DELETE"))).status).toBe(200);
    expect(mocks.dismissWhatsNewRelease).toHaveBeenCalledWith({
      userId: USER,
      releaseId: "passkey-offer",
    });
  });
});
