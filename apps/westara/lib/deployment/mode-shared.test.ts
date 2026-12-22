import { describe, expect, it } from "vitest";

import {
  parseDeploymentMode,
  resolveDeploymentModeFromEnv,
} from "@/lib/deployment/mode-shared";

describe("deployment mode", () => {
  it("parses explicit modes", () => {
    expect(parseDeploymentMode("sovereign")).toBe("sovereign");
    expect(parseDeploymentMode("saas")).toBe("saas");
    expect(parseDeploymentMode("invalid")).toBeNull();
  });

  it("prefers DEPLOYMENT_MODE over SOVEREIGN_MODE", () => {
    expect(
      resolveDeploymentModeFromEnv({
        deploymentMode: "saas",
        sovereignModeFlag: "true",
      }),
    ).toBe("saas");
  });

  it("falls back to sovereign when SOVEREIGN_MODE=true", () => {
    expect(
      resolveDeploymentModeFromEnv({
        sovereignModeFlag: "true",
      }),
    ).toBe("sovereign");
  });

  it("defaults to saas", () => {
    expect(resolveDeploymentModeFromEnv({})).toBe("saas");
  });
});
