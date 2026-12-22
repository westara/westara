import { describe, expect, it } from "vitest";

import { parseDotenvAssignment } from "@/lib/env-root-local-shared";

describe("parseDotenvAssignment", () => {
  it("strips unquoted inline comments and keeps quoted hashes", () => {
    expect(parseDotenvAssignment("NEXTAUTH_SECRET=abc # comment")).toEqual({
      key: "NEXTAUTH_SECRET",
      value: "abc",
    });
    expect(
      parseDotenvAssignment('NEXTAUTH_SECRET="abc # not-comment"'),
    ).toEqual({
      key: "NEXTAUTH_SECRET",
      value: "abc # not-comment",
    });
    expect(parseDotenvAssignment("FOO=bar#kept")).toEqual({
      key: "FOO",
      value: "bar#kept",
    });
  });

  it("skips blank, comment, and export-prefixed empty keys", () => {
    expect(parseDotenvAssignment("")).toBeNull();
    expect(parseDotenvAssignment("# NEXTAUTH_SECRET=nope")).toBeNull();
    expect(parseDotenvAssignment("export AUTH_SECRET=xyz")).toEqual({
      key: "AUTH_SECRET",
      value: "xyz",
    });
  });
});
