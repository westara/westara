import { describe, expect, it } from "vitest";
import {
  isSecurityNameCompatible,
  normalizeSecurityNameForMatch,
  securityNameMismatchMessage,
} from "@/lib/captain/pricing/security-name-match-shared";

describe("normalizeSecurityNameForMatch", () => {
  it("strips legal suffixes and noise", () => {
    expect(normalizeSecurityNameForMatch("Topicus.com Inc.")).toBe(
      "topicus.com",
    );
    expect(normalizeSecurityNameForMatch("The Oncology Institute, Inc.")).toBe(
      "oncology institute",
    );
  });
});

describe("isSecurityNameCompatible", () => {
  it("accepts Topicus label vs Yahoo Topicus.com Inc.", () => {
    expect(isSecurityNameCompatible("TOPICUS", "Topicus.com Inc.")).toBe(true);
    expect(isSecurityNameCompatible("Topicus.com", "Topicus.com Inc.")).toBe(
      true,
    );
  });

  it("rejects Topicus vs Oncology Institute", () => {
    expect(
      isSecurityNameCompatible("TOPICUS", "The Oncology Institute, Inc."),
    ).toBe(false);
    expect(
      isSecurityNameCompatible(
        "Topicus.com Inc.",
        "The Oncology Institute, Inc.",
      ),
    ).toBe(false);
  });

  it("accepts when expected name is missing or ticker-like", () => {
    expect(isSecurityNameCompatible(null, "Topicus.com Inc.")).toBe(true);
    expect(
      isSecurityNameCompatible("TOI", "The Oncology Institute, Inc."),
    ).toBe(true);
    expect(isSecurityNameCompatible("", "Anything")).toBe(true);
  });

  it("accepts SAP variants", () => {
    expect(isSecurityNameCompatible("SAP SE", "SAP SE")).toBe(true);
    expect(isSecurityNameCompatible("SAP", "SAP SE")).toBe(true);
  });

  it("accepts Occidental / OXY style shortenings", () => {
    expect(
      isSecurityNameCompatible(
        "Occidental Petroleum",
        "Occidental Petroleum Corporation",
      ),
    ).toBe(true);
  });

  it("accepts Texas Pacific Land bank label and rejects Latecoere", () => {
    expect(
      isSecurityNameCompatible(
        "TEXAS PAC.LD CORP. DL-,01",
        "Texas Pacific Land Corporation",
      ),
    ).toBe(true);
    expect(
      isSecurityNameCompatible("TEXAS PAC.LD CORP. DL-,01", "Latecoere S.A."),
    ).toBe(false);
  });
});

describe("securityNameMismatchMessage", () => {
  it("includes names and optional ticker", () => {
    expect(
      securityNameMismatchMessage(
        "TOPICUS",
        "The Oncology Institute, Inc.",
        "TOI",
      ),
    ).toMatch(/TOPICUS/);
    expect(
      securityNameMismatchMessage(
        "TOPICUS",
        "The Oncology Institute, Inc.",
        "TOI",
      ),
    ).toMatch(/Oncology/);
    expect(
      securityNameMismatchMessage(
        "TOPICUS",
        "The Oncology Institute, Inc.",
        "TOI",
      ),
    ).toMatch(/TOI/);
  });
});
