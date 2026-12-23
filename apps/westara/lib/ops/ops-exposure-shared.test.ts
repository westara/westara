import { describe, expect, it } from "vitest";

import {
  isOpsEnabled,
  resolveOpsExposure,
} from "@/lib/ops/ops-exposure-shared";

const prod = { NODE_ENV: "production" } as const;
const allowlist = "203.0.113.7,198.51.100.0/24";

describe("isOpsEnabled", () => {
  it("defaults off for deployed builds and on for local dev / E2E", () => {
    expect(isOpsEnabled(prod)).toBe(false);
    expect(isOpsEnabled({ NODE_ENV: "test" })).toBe(false);
    expect(isOpsEnabled({})).toBe(false);
    expect(isOpsEnabled({ NODE_ENV: "development" })).toBe(true);
    expect(isOpsEnabled({ ...prod, E2E_SKIP_RATE_LIMITS: "true" })).toBe(true);
  });

  it("treats a blank value like unset", () => {
    expect(isOpsEnabled({ ...prod, OPS_ENABLED: "  " })).toBe(false);
    expect(isOpsEnabled({ NODE_ENV: "development", OPS_ENABLED: "" })).toBe(
      true,
    );
  });

  it("only the exact value true turns it on", () => {
    expect(isOpsEnabled({ ...prod, OPS_ENABLED: "true" })).toBe(true);
    expect(isOpsEnabled({ ...prod, OPS_ENABLED: " true " })).toBe(true);
    for (const value of ["1", "yes", "TRUE", "on"]) {
      expect(isOpsEnabled({ ...prod, OPS_ENABLED: value })).toBe(false);
    }
  });

  it("an explicit false turns it off in dev and E2E too", () => {
    expect(
      isOpsEnabled({ NODE_ENV: "development", OPS_ENABLED: "false" }),
    ).toBe(false);
    expect(
      isOpsEnabled({ E2E_SKIP_RATE_LIMITS: "true", OPS_ENABLED: "false" }),
    ).toBe(false);
  });

  it("hard-disables ops in sovereign mode regardless of OPS_ENABLED, dev, or E2E", () => {
    expect(
      isOpsEnabled({
        ...prod,
        DEPLOYMENT_MODE: "sovereign",
        OPS_ENABLED: "true",
      }),
    ).toBe(false);
    expect(
      isOpsEnabled({
        NODE_ENV: "development",
        DEPLOYMENT_MODE: "SOVEREIGN",
        OPS_ENABLED: "true",
      }),
    ).toBe(false);
    expect(
      isOpsEnabled({
        ...prod,
        SOVEREIGN_MODE: "true",
        E2E_SKIP_RATE_LIMITS: "true",
        OPS_ENABLED: "true",
      }),
    ).toBe(false);
    expect(
      isOpsEnabled({
        ...prod,
        DEPLOYMENT_MODE: "saas",
        OPS_ENABLED: "true",
      }),
    ).toBe(true);
  });
});

describe("resolveOpsExposure", () => {
  it("disabled wins before the allowlist", () => {
    expect(
      resolveOpsExposure(
        { ...prod, OPS_IP_ALLOWLIST: allowlist },
        "203.0.113.7",
      ),
    ).toBe("disabled");
    expect(
      resolveOpsExposure(
        { NODE_ENV: "development", OPS_ENABLED: "false" },
        "127.0.0.1",
      ),
    ).toBe("disabled");
  });

  it("production without an allowlist fails closed", () => {
    expect(
      resolveOpsExposure({ ...prod, OPS_ENABLED: "true" }, "203.0.113.7"),
    ).toBe("allowlist_missing");
    expect(
      resolveOpsExposure(
        { ...prod, OPS_ENABLED: "true", OPS_IP_ALLOWLIST: " , " },
        "203.0.113.7",
      ),
    ).toBe("allowlist_missing");
  });

  it("production with an allowlist checks the client IP", () => {
    const env = { ...prod, OPS_ENABLED: "true", OPS_IP_ALLOWLIST: allowlist };
    expect(resolveOpsExposure(env, "203.0.113.7")).toBe("allow");
    expect(resolveOpsExposure(env, "198.51.100.42")).toBe("allow");
    expect(resolveOpsExposure(env, "203.0.113.8")).toBe("ip_blocked");
    expect(resolveOpsExposure(env, null)).toBe("ip_blocked");
    expect(resolveOpsExposure(env, "")).toBe("ip_blocked");
  });

  it("local dev and E2E skip the allowlist", () => {
    expect(resolveOpsExposure({ NODE_ENV: "development" }, null)).toBe("allow");
    expect(
      resolveOpsExposure(
        { NODE_ENV: "development", OPS_IP_ALLOWLIST: allowlist },
        "10.0.0.1",
      ),
    ).toBe("allow");
    expect(
      resolveOpsExposure({ ...prod, E2E_SKIP_RATE_LIMITS: "true" }, null),
    ).toBe("allow");
  });

  it("outside production an unset allowlist stays open once enabled", () => {
    expect(
      resolveOpsExposure({ NODE_ENV: "test", OPS_ENABLED: "true" }, null),
    ).toBe("allow");
    expect(
      resolveOpsExposure(
        { NODE_ENV: "test", OPS_ENABLED: "true", OPS_IP_ALLOWLIST: allowlist },
        "10.0.0.1",
      ),
    ).toBe("ip_blocked");
  });

  it("returns disabled in sovereign mode even with OPS_ENABLED=true and allowlisted IP", () => {
    expect(
      resolveOpsExposure(
        {
          ...prod,
          DEPLOYMENT_MODE: "sovereign",
          OPS_ENABLED: "true",
          OPS_IP_ALLOWLIST: allowlist,
        },
        "203.0.113.7",
      ),
    ).toBe("disabled");
    expect(
      resolveOpsExposure(
        {
          NODE_ENV: "development",
          DEPLOYMENT_MODE: "sovereign",
          OPS_ENABLED: "true",
        },
        "127.0.0.1",
      ),
    ).toBe("disabled");
    expect(
      resolveOpsExposure(
        {
          ...prod,
          SOVEREIGN_MODE: "true",
          E2E_SKIP_RATE_LIMITS: "true",
          OPS_ENABLED: "true",
        },
        "203.0.113.7",
      ),
    ).toBe("disabled");
  });
});
