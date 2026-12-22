import { describe, expect, it } from "vitest";

import {
  ALLOWED_CI_SKIPS,
  type AllowedSkip,
  escapeAnnotation,
  judgeSkips,
  parseSkipPolicy,
  type SkippedTest,
} from "./e2e-skip-guard-shared";

const allowedSkip: SkippedTest = {
  file: "e2e/example-vendor.spec.ts",
  line: 20,
  title: "vendor sheet opens when the vendor is configured",
  reason: "Requires vendor adapter",
};
const allowList: AllowedSkip[] = [
  {
    file: allowedSkip.file,
    title: allowedSkip.title,
    why: "fixture: allowed in these tests only",
  },
];
const unexpectedSkip: SkippedTest = {
  file: "e2e/bridge-login.spec.ts",
  line: 13,
  title: "bridge loads after login without server error",
  reason: "env, missing",
};

describe("e2e skip guard", () => {
  it("parses only fail and report; anything else is off", () => {
    expect(parseSkipPolicy("fail")).toBe("fail");
    expect(parseSkipPolicy("report")).toBe("report");
    expect(parseSkipPolicy(undefined)).toBe("off");
    expect(parseSkipPolicy("FAIL")).toBe("off");
    expect(parseSkipPolicy("")).toBe("off");
  });

  it("fails a fail-policy run on a skip outside the allowlist", () => {
    const v = judgeSkips([allowedSkip, unexpectedSkip], "fail", allowList);
    expect(v.fail).toBe(true);
    expect(v.unexpected).toEqual([unexpectedSkip]);
    expect(v.allowed).toEqual([allowedSkip]);
    expect(v.annotations[0]).toMatch(/^::warning file=apps\/westara\/e2e\//);
    expect(v.annotations[1]).toMatch(/^::error file=/);
    expect(v.summary).toContain("1 unexpected skip(s) fail this run");
    expect(v.summary).toContain("ALLOWED_CI_SKIPS");
  });

  it("passes a fail-policy run when every skip is allowed", () => {
    const v = judgeSkips([allowedSkip], "fail", allowList);
    expect(v.fail).toBe(false);
    expect(v.annotations).toHaveLength(1);
    expect(v.annotations[0]).toMatch(/^::warning /);
  });

  it("never fails a report-policy run but still lists every skip", () => {
    const v = judgeSkips([unexpectedSkip], "report");
    expect(v.fail).toBe(false);
    expect(v.annotations[0]).toMatch(/^::warning /);
    expect(v.summary).toContain("`e2e/bridge-login.spec.ts:13`");
  });

  it("is silent when off or when nothing was skipped", () => {
    expect(judgeSkips([unexpectedSkip], "off")).toMatchObject({
      fail: false,
      annotations: [],
      summary: "",
    });
    expect(judgeSkips([], "fail")).toMatchObject({ fail: false, summary: "" });
  });

  it("escapes workflow-command characters in messages and properties", () => {
    expect(escapeAnnotation("50%\nnext\r")).toBe("50%25%0Anext%0D");
    const v = judgeSkips(
      [{ ...unexpectedSkip, file: "e2e/a:b,c.spec.ts", reason: "x|y" }],
      "report",
    );
    expect(v.annotations[0]).toContain(
      "file=apps/westara/e2e/a%3Ab%2Cc.spec.ts",
    );
    expect(v.summary).toContain("x\\|y");
  });

  it("does not allowlist the AIS bank-connect test (CI stubs finAPI)", () => {
    expect(
      ALLOWED_CI_SKIPS.some(
        (a) => a.file === "e2e/accounts-hub-actions.spec.ts",
      ),
    ).toBe(false);
  });

  it("keeps a reason on every allowlist entry", () => {
    expect(ALLOWED_CI_SKIPS.length).toBeLessThanOrEqual(5);
    for (const entry of ALLOWED_CI_SKIPS) {
      expect(entry.file).toMatch(/^e2e\/.+\.spec\.ts$/);
      expect(entry.why.length).toBeGreaterThan(10);
    }
  });
});
