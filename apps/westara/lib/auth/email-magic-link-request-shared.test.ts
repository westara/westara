import { describe, expect, it, vi } from "vitest";

import { emailMagicLinkRegisterGate } from "./email-magic-link-register-gate-shared";
import {
  decideEmailVerificationRequest,
  emailVerifyRequestJsonUrl,
  equalizeMagicLinkNeutralTiming,
  MAGIC_LINK_NEUTRAL_FLOOR_MS,
  magicLinkSignInFromOutcome,
  nextAuthApiBase,
  resolveEmailVerificationRequest,
} from "./email-magic-link-request-shared";

describe("decideEmailVerificationRequest", () => {
  it("fails closed on Turnstile before any budget or gate", () => {
    expect(
      decideEmailVerificationRequest({
        turnstileOk: false,
        emailBudgetOk: false,
        ipBudgetOk: false,
        gateOk: false,
      }),
    ).toEqual({ kind: "turnstile_failed" });
  });

  it("returns the same neutral outcome when either budget is spent", () => {
    expect(
      decideEmailVerificationRequest({
        turnstileOk: true,
        emailBudgetOk: false,
        ipBudgetOk: true,
        gateOk: true,
      }),
    ).toEqual({ kind: "neutral" });
    expect(
      decideEmailVerificationRequest({
        turnstileOk: true,
        emailBudgetOk: true,
        ipBudgetOk: false,
        gateOk: false,
      }),
    ).toEqual({ kind: "neutral" });
  });

  it("returns neutral for a closed-registration or invite deny", () => {
    expect(
      decideEmailVerificationRequest({
        turnstileOk: true,
        emailBudgetOk: true,
        ipBudgetOk: true,
        gateOk: false,
      }),
    ).toEqual({ kind: "neutral" });
  });

  it("sends only when Turnstile, both budgets, and the gate all pass", () => {
    expect(
      decideEmailVerificationRequest({
        turnstileOk: true,
        emailBudgetOk: true,
        ipBudgetOk: true,
        gateOk: true,
      }),
    ).toEqual({ kind: "send" });
  });
});

describe("resolveEmailVerificationRequest", () => {
  it("does not load the gate when the email budget is spent", async () => {
    const loadGate = vi.fn(async () => true);
    await expect(
      resolveEmailVerificationRequest({
        emailBudgetOk: false,
        ipBudgetOk: true,
        loadGate,
      }),
    ).resolves.toBe("neutral");
    expect(loadGate).not.toHaveBeenCalled();
  });

  it("does not load the gate when the IP budget is spent", async () => {
    const loadGate = vi.fn(async () => false);
    await expect(
      resolveEmailVerificationRequest({
        emailBudgetOk: true,
        ipBudgetOk: false,
        loadGate,
      }),
    ).resolves.toBe("neutral");
    expect(loadGate).not.toHaveBeenCalled();
  });

  it("loads the gate only after both budgets pass and stays neutral on deny", async () => {
    const loadGate = vi.fn(async () => false);
    await expect(
      resolveEmailVerificationRequest({
        emailBudgetOk: true,
        ipBudgetOk: true,
        loadGate,
      }),
    ).resolves.toBe("neutral");
    expect(loadGate).toHaveBeenCalledTimes(1);
  });

  it("sends when the gate allows the address", async () => {
    const loadGate = vi.fn(async () => true);
    await expect(
      resolveEmailVerificationRequest({
        emailBudgetOk: true,
        ipBudgetOk: true,
        loadGate,
      }),
    ).resolves.toBe("send");
  });
});

const APP_ORIGIN = "https://app.westara.io";

/**
 * Mirrors next-auth `core/routes/signin.js` (string return skips the mailer)
 * and `core/lib/email/signin.js` (a real send's JSON url).
 */
function nextAuthEmailJson(
  signInReturn: true | string,
  mailerUrl: string,
  sendMail: () => void,
): { status: 200; body: { url: string } } {
  if (typeof signInReturn === "string") {
    return { status: 200, body: { url: signInReturn } };
  }
  sendMail();
  return { status: 200, body: { url: mailerUrl } };
}

describe("magic-link request responses", () => {
  const authBase = nextAuthApiBase({ nextAuthUrl: APP_ORIGIN });
  const expectedUrl = emailVerifyRequestJsonUrl(authBase);

  async function branch(input: {
    emailBudgetOk: boolean;
    ipBudgetOk: boolean;
    existingUser: boolean;
    registrationEnabled: boolean;
    preview?: { email: string; expired: boolean } | null;
  }) {
    let gateLoads = 0;
    const outcome = await resolveEmailVerificationRequest({
      emailBudgetOk: input.emailBudgetOk,
      ipBudgetOk: input.ipBudgetOk,
      loadGate: async () => {
        gateLoads += 1;
        return emailMagicLinkRegisterGate({
          existingUser: input.existingUser,
          registrationEnabled: input.registrationEnabled,
          preview: input.preview ?? null,
          email: "person@example.com",
        }).ok;
      },
    });
    return {
      gateLoads,
      ...magicLinkSignInFromOutcome({ outcome, authBase }),
    };
  }

  it("builds the same verify-request url NextAuth returns after a send", () => {
    expect(nextAuthApiBase({ nextAuthUrl: "https://app.westara.io" })).toBe(
      "https://app.westara.io/api/auth",
    );
    expect(nextAuthApiBase({ nextAuthUrl: "https://app.westara.io/" })).toBe(
      "https://app.westara.io/api/auth",
    );
    expect(
      nextAuthApiBase({ nextAuthUrl: "http://localhost:3003/api/auth" }),
    ).toBe("http://localhost:3003/api/auth");
    expect(nextAuthApiBase({})).toBe("http://localhost:3000/api/auth");
    expect(
      nextAuthApiBase({
        vercel: "1",
        forwardedHost: "preview.example",
        forwardedProto: "https",
      }),
    ).toBe("https://preview.example/api/auth");
    expect(expectedUrl).toBe(
      "https://app.westara.io/api/auth/verify-request?provider=email&type=email",
    );
  });

  it("returns the same JSON url for send, closed registration, unknown address, and a spent budget", async () => {
    const realSend = await branch({
      emailBudgetOk: true,
      ipBudgetOk: true,
      existingUser: true,
      registrationEnabled: false,
    });
    const closedRegistration = await branch({
      emailBudgetOk: true,
      ipBudgetOk: true,
      existingUser: false,
      registrationEnabled: false,
    });
    const unknownAddress = await branch({
      emailBudgetOk: true,
      ipBudgetOk: true,
      existingUser: false,
      registrationEnabled: true,
    });
    const spentEmail = await branch({
      emailBudgetOk: false,
      ipBudgetOk: true,
      existingUser: false,
      registrationEnabled: false,
    });
    const spentIp = await branch({
      emailBudgetOk: true,
      ipBudgetOk: false,
      existingUser: true,
      registrationEnabled: true,
    });
    const inviteMismatch = await branch({
      emailBudgetOk: true,
      ipBudgetOk: true,
      existingUser: false,
      registrationEnabled: true,
      preview: { email: "other@example.com", expired: false },
    });

    const cases = [
      { name: "real send", result: realSend, mail: true, gateLoads: 1 },
      {
        name: "closed registration",
        result: closedRegistration,
        mail: false,
        gateLoads: 1,
      },
      {
        name: "unknown address",
        result: unknownAddress,
        mail: true,
        gateLoads: 1,
      },
      { name: "spent email", result: spentEmail, mail: false, gateLoads: 0 },
      { name: "spent ip", result: spentIp, mail: false, gateLoads: 0 },
      {
        name: "invite mismatch",
        result: inviteMismatch,
        mail: false,
        gateLoads: 1,
      },
    ];

    const bodies = cases.map(({ name, result, mail, gateLoads }) => {
      const sendMail = vi.fn();
      const json = nextAuthEmailJson(
        result.signInReturn,
        result.clientUrl,
        sendMail,
      );
      expect(result.gateLoads, name).toBe(gateLoads);
      expect(result.mail, name).toBe(mail);
      expect(sendMail, name).toHaveBeenCalledTimes(mail ? 1 : 0);
      expect(result.signInReturn, name).toEqual(mail ? true : expectedUrl);
      expect(json, name).toEqual({ status: 200, body: { url: expectedUrl } });
      return json;
    });

    expect(new Set(bodies.map((body) => JSON.stringify(body))).size).toBe(1);
    expect(bodies[0]?.body.url).not.toBe("/login?verify=1");
  });

  it("pads a non-send up to the floor without mailing", async () => {
    expect(MAGIC_LINK_NEUTRAL_FLOOR_MS).toBeGreaterThanOrEqual(200);
    expect(MAGIC_LINK_NEUTRAL_FLOOR_MS).toBeLessThanOrEqual(800);
    const sleep = vi.fn(async () => undefined);
    const tokenWork = vi.fn();
    await equalizeMagicLinkNeutralTiming({
      startedAt: 1_000,
      now: () => 1_050,
      floorMs: 400,
      sleep,
      tokenWork,
    });
    expect(tokenWork).toHaveBeenCalledTimes(1);
    expect(sleep).toHaveBeenCalledWith(350);

    sleep.mockClear();
    await equalizeMagicLinkNeutralTiming({
      startedAt: 0,
      now: () => 500,
      floorMs: 400,
      sleep,
      tokenWork,
    });
    expect(sleep).not.toHaveBeenCalled();
  });
});
