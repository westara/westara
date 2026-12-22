import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

/** § 312k / § 356a pages must never require or redirect on a session. */
describe("public contract pages", () => {
  it.each(["widerrufen"])("%s has no auth gate", (slug) => {
    const src = readFileSync(path.join(__dirname, slug, "page.tsx"), "utf8");
    expect(src).not.toMatch(/getSession|getApiUserId|requireUser|redirect\(/);
    expect(src).toContain("ContractRequestFlow");
  });

  it("/einwand (objection link) has no auth gate and only records on click", () => {
    const src = readFileSync(
      path.join(__dirname, "einwand", "page.tsx"),
      "utf8",
    );
    expect(src).not.toMatch(/getSession|getApiUserId|requireUser|redirect\(/);
    expect(src).toContain("ContractObjectionFlow");
  });

  it("withdraw and cancel stay one column, not the login split", () => {
    const flow = readFileSync(
      path.join(__dirname, "../../components/legal/contract-request-flow.tsx"),
      "utf8",
    );
    const objection = readFileSync(
      path.join(
        __dirname,
        "../../components/legal/contract-objection-flow.tsx",
      ),
      "utf8",
    );
    expect(flow).toContain("auth-conversion--document");
    expect(objection).toContain("auth-conversion--document");
    expect(flow).not.toContain("auth-conversion-brand");
    expect(objection).not.toContain("auth-conversion-brand");
  });

  it.each([
    ["cancel", "kuendigen"],
    ["withdraw", "widerrufen"],
  ])("/%s aliases /%s", (alias, target) => {
    const src = readFileSync(path.join(__dirname, alias, "page.tsx"), "utf8");
    expect(src).toContain(`../${target}/page`);
  });
});
