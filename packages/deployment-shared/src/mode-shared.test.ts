import { describe, expect, it } from "vitest";

import {
  DEFAULT_DEPLOYMENT_MODE,
  deploymentModeLabel,
  isSovereignModeFlag,
  parseDeploymentMode,
  resolveDeploymentModeFromEnv,
} from "./mode-shared";

describe("parseDeploymentMode", () => {
  it("accepts sovereign and saas (case-insensitive)", () => {
    expect(parseDeploymentMode("saas")).toBe("saas");
    expect(parseDeploymentMode("SOVEREIGN")).toBe("sovereign");
  });

  it("returns null for unknown values", () => {
    expect(parseDeploymentMode("")).toBeNull();
    expect(parseDeploymentMode("hybrid")).toBeNull();
    expect(parseDeploymentMode(null)).toBeNull();
  });
});

describe("resolveDeploymentModeFromEnv", () => {
  it("prefers explicit DEPLOYMENT_MODE", () => {
    expect(
      resolveDeploymentModeFromEnv({
        deploymentMode: "sovereign",
        sovereignModeFlag: "false",
      }),
    ).toBe("sovereign");
  });

  it("falls back to legacy SOVEREIGN_MODE flag", () => {
    expect(
      resolveDeploymentModeFromEnv({
        deploymentMode: undefined,
        sovereignModeFlag: "true",
      }),
    ).toBe("sovereign");
  });

  it("defaults to saas", () => {
    expect(resolveDeploymentModeFromEnv({})).toBe(DEFAULT_DEPLOYMENT_MODE);
    expect(resolveDeploymentModeFromEnv({})).toBe("saas");
  });
});

describe("isSovereignModeFlag", () => {
  it("accepts common truthy forms", () => {
    expect(isSovereignModeFlag("true")).toBe(true);
    expect(isSovereignModeFlag("1")).toBe(true);
    expect(isSovereignModeFlag("yes")).toBe(true);
    expect(isSovereignModeFlag("no")).toBe(false);
  });
});

describe("deploymentModeLabel", () => {
  it("returns stable human labels", () => {
    expect(deploymentModeLabel("saas")).toContain("SaaS");
    expect(deploymentModeLabel("sovereign")).toBe("Sovereign (StartOS)");
  });
});
