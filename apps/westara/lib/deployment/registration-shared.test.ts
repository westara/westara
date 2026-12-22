import { describe, expect, it } from "vitest";

import { resolveRegistrationEnabled } from "@/lib/deployment/registration-shared";

describe("resolveRegistrationEnabled", () => {
  it("honors REGISTRATION_ENABLED over mode defaults", () => {
    expect(
      resolveRegistrationEnabled({
        registrationEnabled: "true",
        deploymentMode: "sovereign",
        nodeEnv: "production",
      }),
    ).toBe(true);
  });

  it("closes sovereign registration in production by default", () => {
    expect(
      resolveRegistrationEnabled({
        deploymentMode: "sovereign",
        nodeEnv: "production",
      }),
    ).toBe(false);
  });

  it("opens saas registration in production by default", () => {
    expect(
      resolveRegistrationEnabled({
        deploymentMode: "saas",
        nodeEnv: "production",
      }),
    ).toBe(true);
  });

  it("allows dev registration in sovereign mode", () => {
    expect(
      resolveRegistrationEnabled({
        deploymentMode: "sovereign",
        nodeEnv: "development",
      }),
    ).toBe(true);
  });
});
