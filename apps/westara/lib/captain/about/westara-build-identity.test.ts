import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  deriveWestaraBuildIdentity,
  formatWestaraBuildDate,
  shortWestaraCommit,
  WESTARA_BUILD_LOCAL,
} from "@/lib/captain/about/westara-build-identity";
import { readWestaraBuildIdentity } from "@/lib/captain/about/westara-build-identity-public";

describe("deriveWestaraBuildIdentity", () => {
  it("uses the build date and a 7-char commit", () => {
    expect(
      deriveWestaraBuildIdentity({
        packageVersion: "0.1.0",
        buildDate: "2026-10-05T18:04:00.000Z",
        commitSha: "ABCDEF1234567890abcd",
      }),
    ).toEqual({
      version: "2026.10.05",
      commit: "abcdef1",
      line: "2026.10.05 · abcdef1",
    });
  });

  it("falls back to the package version when the date is missing or invalid", () => {
    expect(
      deriveWestaraBuildIdentity({
        packageVersion: "0.1.0",
        buildDate: "2026-02-31",
        commitSha: "abc1234",
      }),
    ).toEqual({
      version: "0.1.0",
      commit: "abc1234",
      line: "0.1.0 · abc1234",
    });
  });

  it("says local when nothing real is available", () => {
    const identity = deriveWestaraBuildIdentity({});
    expect(identity).toEqual({
      version: WESTARA_BUILD_LOCAL,
      commit: WESTARA_BUILD_LOCAL,
      line: "local · local",
    });
    expect(identity.line).not.toContain("3a6ca112");
    expect(identity.line).not.toContain("2026.10.05");
  });

  it("rejects a short or non-hex commit instead of inventing one", () => {
    expect(shortWestaraCommit("abc")).toBeNull();
    expect(shortWestaraCommit("not-a-sha")).toBeNull();
    expect(shortWestaraCommit(" local ")).toBeNull();
    expect(
      deriveWestaraBuildIdentity({
        packageVersion: "0.1.0",
        commitSha: "HEAD",
      }).commit,
    ).toBe(WESTARA_BUILD_LOCAL);
  });

  it("rejects a calendar day that does not exist", () => {
    expect(formatWestaraBuildDate("2026-13-01")).toBeNull();
    expect(formatWestaraBuildDate("nope")).toBeNull();
  });
});

describe("readWestaraBuildIdentity", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("reads the inlined public build env", () => {
    vi.stubEnv("NEXT_PUBLIC_WESTARA_PACKAGE_VERSION", "0.1.0");
    vi.stubEnv("NEXT_PUBLIC_WESTARA_BUILD_DATE", "2026-10-05");
    vi.stubEnv("NEXT_PUBLIC_WESTARA_GIT_COMMIT", "abcdef1234567890");
    expect(readWestaraBuildIdentity().line).toBe("2026.10.05 · abcdef1");
  });

  it("stays local when the public env is empty", () => {
    vi.stubEnv("NEXT_PUBLIC_WESTARA_PACKAGE_VERSION", "");
    vi.stubEnv("NEXT_PUBLIC_WESTARA_BUILD_DATE", "");
    vi.stubEnv("NEXT_PUBLIC_WESTARA_GIT_COMMIT", "");
    expect(readWestaraBuildIdentity().line).toBe("local · local");
  });
});

describe("next build env", () => {
  it("inlines the package version, build date, and git commit", () => {
    const config = readFileSync(
      fileURLToPath(new URL("../../../next.config.ts", import.meta.url)),
      "utf8",
    );
    expect(config).toContain("NEXT_PUBLIC_WESTARA_PACKAGE_VERSION");
    expect(config).toContain("NEXT_PUBLIC_WESTARA_BUILD_DATE");
    expect(config).toContain("NEXT_PUBLIC_WESTARA_GIT_COMMIT");
    expect(config).toContain("VERCEL_GIT_COMMIT_SHA");
    expect(config).toContain('git", ["rev-parse", "--short=7", "HEAD"]');
    expect(config).toContain(
      "name: westaraProductVersion || readWestaraPackageVersion() || undefined",
    );
    expect(config).toContain("NEXT_PUBLIC_WESTARA_PRODUCT_VERSION");
    expect(config).toContain("dist: resolveSentryDist()");
    expect(config).not.toContain("3a6ca112");
  });
});
