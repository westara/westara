import { afterEach, describe, expect, it, vi } from "vitest";

import {
  getOssSourceCodeUrl,
  isOssSourceLinkEnabled,
  parseOssSourceLinkEnabled,
  WESTARA_SOURCE_CODE_URL,
} from "./oss-source-link-shared";

describe("oss-source-link-shared", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("parses boolean-ish env flag values with default OFF", () => {
    expect(parseOssSourceLinkEnabled(undefined)).toBe(false);
    expect(parseOssSourceLinkEnabled(null)).toBe(false);
    expect(parseOssSourceLinkEnabled("")).toBe(false);
    expect(parseOssSourceLinkEnabled("false")).toBe(false);
    expect(parseOssSourceLinkEnabled("0")).toBe(false);
    expect(parseOssSourceLinkEnabled("no")).toBe(false);

    expect(parseOssSourceLinkEnabled("true")).toBe(true);
    expect(parseOssSourceLinkEnabled("TRUE")).toBe(true);
    expect(parseOssSourceLinkEnabled(" 1 ")).toBe(true);
    expect(parseOssSourceLinkEnabled("yes")).toBe(true);
  });

  it("returns false and empty URL when NEXT_PUBLIC_OSS_SOURCE_LINK is unset or falsy", () => {
    vi.stubEnv("NEXT_PUBLIC_OSS_SOURCE_LINK", "");
    expect(isOssSourceLinkEnabled()).toBe(false);
    expect(getOssSourceCodeUrl()).toBe("");

    vi.stubEnv("NEXT_PUBLIC_OSS_SOURCE_LINK", "false");
    expect(isOssSourceLinkEnabled()).toBe(false);
    expect(getOssSourceCodeUrl()).toBe("");
  });

  it("returns true and public repo URL when NEXT_PUBLIC_OSS_SOURCE_LINK is enabled", () => {
    vi.stubEnv("NEXT_PUBLIC_OSS_SOURCE_LINK", "true");
    expect(isOssSourceLinkEnabled()).toBe(true);
    expect(getOssSourceCodeUrl()).toBe(WESTARA_SOURCE_CODE_URL);
    expect(WESTARA_SOURCE_CODE_URL).toBe("https://github.com/westara/westara");
  });
});
