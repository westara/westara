import { describe, expect, it } from "vitest";

import {
  defaultRegistrationEnabled,
  parseTriStateEnvFlag,
  resolveRegistrationEnabled,
} from "./registration-shared";

describe("parseTriStateEnvFlag", () => {
  it("parses truthy / falsy / unset", () => {
    expect(parseTriStateEnvFlag("true")).toBe(true);
    expect(parseTriStateEnvFlag("0")).toBe(false);
    expect(parseTriStateEnvFlag("")).toBeUndefined();
    expect(parseTriStateEnvFlag("maybe")).toBeUndefined();
  });
});

describe("defaultRegistrationEnabled", () => {
  it("is open outside production", () => {
    expect(defaultRegistrationEnabled("saas", "development")).toBe(true);
    expect(defaultRegistrationEnabled("sovereign", "test")).toBe(true);
  });

  it("in production: saas open, sovereign closed", () => {
    expect(defaultRegistrationEnabled("saas", "production")).toBe(true);
    expect(defaultRegistrationEnabled("sovereign", "production")).toBe(false);
  });
});

describe("resolveRegistrationEnabled", () => {
  it("honors explicit ALLOW_REGISTRATION", () => {
    expect(
      resolveRegistrationEnabled({
        allowRegistration: "false",
        deploymentMode: "saas",
        nodeEnv: "production",
      }),
    ).toBe(false);
  });

  it("falls back to mode defaults when unset", () => {
    expect(
      resolveRegistrationEnabled({
        deploymentMode: "sovereign",
        nodeEnv: "production",
      }),
    ).toBe(false);
  });
});
