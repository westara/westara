import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  getBrevoConfig,
  isBrevoConfigured,
  isBrevoSyncEmail,
} from "./brevo-client";

describe("isBrevoConfigured", () => {
  it("is false when the key is missing", () => {
    expect(isBrevoConfigured({})).toBe(false);
    expect(isBrevoConfigured({ BREVO_API_KEY: "" })).toBe(false);
    expect(isBrevoConfigured({ BREVO_API_KEY: "re_not_brevo" })).toBe(false);
  });

  it("is true for an xkeysib- key", () => {
    expect(isBrevoConfigured({ BREVO_API_KEY: "xkeysib-test" })).toBe(true);
  });
});

describe("isBrevoSyncEmail", () => {
  it("drops demo logins from a marketing audience", () => {
    expect(isBrevoSyncEmail("demo-empty@example.com")).toBe(false);
    expect(isBrevoSyncEmail("person@example.net")).toBe(true);
  });
});

describe("getBrevoConfig", () => {
  it("returns not configured without a key and never implies a send", () => {
    expect(
      getBrevoConfig({
        BREVO_MARKETING_FROM: "Westara <hello@news.westara.io>",
      }),
    ).toEqual({
      configured: false,
      marketingFrom: "Westara <hello@news.westara.io>",
    });
  });

  it("reads From when configured", () => {
    expect(
      getBrevoConfig({
        BREVO_API_KEY: "xkeysib-test",
        BREVO_MARKETING_FROM: "Westara <hello@news.westara.io>",
      }),
    ).toEqual({
      configured: true,
      marketingFrom: "Westara <hello@news.westara.io>",
    });
  });
});
