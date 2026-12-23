import { describe, expect, it } from "vitest";

import {
  bankAisChromeConfigured,
  bankAisChromeEntitled,
  bankAisChromeLiveConnect,
  bankAisChromeShowBankPath,
  bankAisEmptyBankOffer,
  bankAisHubConnectOffer,
  bankAisIntegrationsShowsUnavailable,
  bankAisIntegrationsStripStatus,
  bankAisOffersNewLink,
} from "@/lib/captain/bank-ais/bank-ais-chrome-shared";

describe("bankAisChromeConfigured", () => {
  it("keeps the SSR flag until live status arrives", () => {
    expect(bankAisChromeConfigured(undefined, true)).toBe(true);
    expect(bankAisChromeConfigured(undefined, false)).toBe(false);
  });

  it("lets live status win", () => {
    expect(bankAisChromeConfigured(false, true)).toBe(false);
    expect(bankAisChromeConfigured(true, false)).toBe(true);
  });
});

describe("bankAisChromeLiveConnect", () => {
  it("keeps SSR configured + entitled until live status arrives", () => {
    expect(
      bankAisChromeLiveConnect({
        ssrConfigured: true,
        ssrEntitled: true,
      }),
    ).toBe(true);
    expect(
      bankAisChromeLiveConnect({
        ssrConfigured: true,
        ssrEntitled: false,
      }),
    ).toBe(false);
  });

  it("hides gold Connect when live status is not entitled", () => {
    expect(
      bankAisChromeLiveConnect({
        liveConfigured: true,
        ssrConfigured: true,
        liveEntitled: false,
        ssrEntitled: true,
      }),
    ).toBe(false);
  });

  it("uses plan entitlements only while live AIS entitled is missing", () => {
    expect(
      bankAisChromeLiveConnect({
        liveConfigured: true,
        ssrConfigured: true,
        ssrEntitled: false,
        planEntitled: true,
      }),
    ).toBe(true);
  });

  it("does not let a stale plan snapshot override live entitled false", () => {
    expect(
      bankAisChromeLiveConnect({
        liveConfigured: true,
        ssrConfigured: true,
        liveEntitled: false,
        ssrEntitled: false,
        planEntitled: true,
      }),
    ).toBe(false);
  });
});

describe("bankAisChromeEntitled", () => {
  it("lets live false win over SSR and plan", () => {
    expect(bankAisChromeEntitled(false, true, true)).toBe(false);
  });

  it("fills with plan entitlements while live is missing", () => {
    expect(bankAisChromeEntitled(undefined, false, true)).toBe(true);
    expect(bankAisChromeEntitled(undefined, true, false)).toBe(true);
    expect(bankAisChromeEntitled(undefined, false, false)).toBe(false);
  });
});

describe("bankAisChromeShowBankPath", () => {
  it("keeps a bank path for entitled trial even when AIS is off", () => {
    expect(bankAisChromeShowBankPath(false, true)).toBe(true);
    expect(bankAisChromeShowBankPath(true, false)).toBe(true);
    expect(bankAisChromeShowBankPath(false, false)).toBe(false);
  });
});

describe("bankAisHubConnectOffer", () => {
  it("offers connect on Solo trial / paid, upgrade after trial, quiet when off", () => {
    expect(bankAisHubConnectOffer({ configured: true, entitled: true })).toBe(
      "connect",
    );
    expect(bankAisHubConnectOffer({ configured: true, entitled: false })).toBe(
      "upgrade",
    );
    expect(bankAisHubConnectOffer({ configured: false, entitled: true })).toBe(
      "unavailable",
    );
  });

  it("keeps gold Connect on first paint from SSR until live status arrives", () => {
    expect(
      bankAisHubConnectOffer({
        configured: bankAisChromeConfigured(undefined, true),
        entitled: bankAisChromeEntitled(undefined, true, false),
      }),
    ).toBe("connect");
  });
});

describe("bankAisEmptyBankOffer", () => {
  it("omits the bank path only when Free and AIS is off", () => {
    expect(bankAisEmptyBankOffer({ configured: false, entitled: false })).toBe(
      "omit",
    );
    expect(bankAisEmptyBankOffer({ configured: false, entitled: true })).toBe(
      "unavailable",
    );
    expect(bankAisEmptyBankOffer({ configured: true, entitled: false })).toBe(
      "upgrade",
    );
    expect(bankAisEmptyBankOffer({ configured: true, entitled: true })).toBe(
      "connect",
    );
  });
});

describe("bankAisIntegrationsStripStatus", () => {
  it("treats linked remotes as connected even when the adapter is off", () => {
    expect(
      bankAisIntegrationsStripStatus({
        configured: false,
        entitled: false,
        connections: [{ status: "linked" }],
      }),
    ).toBe("connected");
  });

  it("is setup when a login exists but is not linked yet", () => {
    expect(
      bankAisIntegrationsStripStatus({
        configured: true,
        entitled: true,
        connections: [{ status: "pending" }],
      }),
    ).toBe("setup");
  });

  it("is idle when nothing is linked and AIS is off", () => {
    expect(
      bankAisIntegrationsStripStatus({
        configured: false,
        entitled: true,
        connections: [],
      }),
    ).toBe("idle");
  });

  it("is setup when entitled but no login yet", () => {
    expect(
      bankAisIntegrationsStripStatus({
        configured: true,
        entitled: false,
        connections: [],
      }),
    ).toBe("setup");
  });
});

describe("bankAisIntegrationsShowsUnavailable", () => {
  it("is only the adapter-off empty copy, not paused new-connects", () => {
    expect(bankAisIntegrationsShowsUnavailable(false)).toBe(true);
    expect(bankAisIntegrationsShowsUnavailable(true)).toBe(false);
  });
});

describe("bankAisOffersNewLink", () => {
  it("is true only when a new link can be made", () => {
    expect(bankAisOffersNewLink({ configured: true })).toBe(true);
    expect(
      bankAisOffersNewLink({ configured: true, connectsEnabled: true }),
    ).toBe(true);
    expect(
      bankAisOffersNewLink({ configured: true, connectsEnabled: false }),
    ).toBe(false);
    expect(
      bankAisOffersNewLink({ configured: false, connectsEnabled: true }),
    ).toBe(false);
  });
});
