import { describe, expect, it } from "vitest";
import {
  cidLast4,
  etoroConnectEnabledFromEnv,
  etoroScopeIsWrite,
  evaluateEtoroMeProfile,
} from "@/lib/captain/etoro-connect/etoro-connect-scopes-shared";

describe("evaluateEtoroMeProfile", () => {
  it("accepts real Read scopes", () => {
    const result = evaluateEtoroMeProfile({
      realCid: 789012,
      username: "captain",
      scopes: ["etoro-public:real:read", "etoro-public:user-info:read"],
    });
    expect(result).toEqual({
      ok: true,
      realCid: "789012",
      username: "captain",
      cidLast4: "9012",
      scopes: ["etoro-public:real:read", "etoro-public:user-info:read"],
    });
  });

  it("rejects Write keys fail-closed", () => {
    expect(
      evaluateEtoroMeProfile({
        realCid: 1,
        scopes: ["etoro-public:real:read", "etoro-public:real:write"],
      }),
    ).toEqual({ ok: false, code: "WRITE_KEY_REJECTED" });
    expect(etoroScopeIsWrite("etoro-public:trade.real:write")).toBe(true);
  });

  it("rejects missing Read and demo-only", () => {
    expect(
      evaluateEtoroMeProfile({
        realCid: 1,
        scopes: ["etoro-public:user-info:read"],
      }),
    ).toEqual({ ok: false, code: "READ_SCOPE_MISSING" });
    expect(
      evaluateEtoroMeProfile({
        demoCid: 99,
        scopes: ["etoro-public:demo:read"],
      }),
    ).toEqual({ ok: false, code: "DEMO_KEY_REJECTED" });
    expect(evaluateEtoroMeProfile(null)).toEqual({
      ok: false,
      code: "INVALID_KEY",
    });
  });
});

describe("etoroConnectEnabledFromEnv", () => {
  it("requires explicit true", () => {
    expect(etoroConnectEnabledFromEnv("true")).toBe(true);
    expect(etoroConnectEnabledFromEnv("TRUE")).toBe(true);
    expect(etoroConnectEnabledFromEnv("false")).toBe(false);
    expect(etoroConnectEnabledFromEnv(undefined)).toBe(false);
    expect(etoroConnectEnabledFromEnv("1")).toBe(false);
  });
});

describe("cidLast4", () => {
  it("pads short ids", () => {
    expect(cidLast4("12")).toBe("0012");
    expect(cidLast4("789012")).toBe("9012");
  });
});
