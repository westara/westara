import { describe, expect, it } from "vitest";

import {
  isClientIpInOpsAllowlist,
  parseOpsIpAllowlist,
} from "@/lib/ops/ops-ip-allowlist-shared";

describe("parseOpsIpAllowlist", () => {
  it("parses comma-separated entries", () => {
    expect(parseOpsIpAllowlist(" 203.0.113.7 , 198.51.100.0/24 ")).toEqual([
      "203.0.113.7",
      "198.51.100.0/24",
    ]);
  });

  it("returns empty list when unset", () => {
    expect(parseOpsIpAllowlist(undefined)).toEqual([]);
    expect(parseOpsIpAllowlist("   ")).toEqual([]);
  });
});

describe("isClientIpInOpsAllowlist", () => {
  it("allows all when allowlist is empty", () => {
    expect(isClientIpInOpsAllowlist("203.0.113.7", [])).toBe(true);
    expect(isClientIpInOpsAllowlist(null, [])).toBe(true);
  });

  it("matches exact IPv4", () => {
    expect(
      isClientIpInOpsAllowlist("203.0.113.7", ["203.0.113.7", "10.0.0.1"]),
    ).toBe(true);
    expect(isClientIpInOpsAllowlist("203.0.113.8", ["203.0.113.7"])).toBe(
      false,
    );
  });

  it("matches CIDR ranges", () => {
    expect(isClientIpInOpsAllowlist("198.51.100.42", ["198.51.100.0/24"])).toBe(
      true,
    );
    expect(isClientIpInOpsAllowlist("198.51.101.1", ["198.51.100.0/24"])).toBe(
      false,
    );
  });

  it("denies when client IP is unknown and allowlist is set", () => {
    expect(isClientIpInOpsAllowlist(null, ["203.0.113.7"])).toBe(false);
  });
});
