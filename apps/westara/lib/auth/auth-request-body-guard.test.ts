/**
 * Mechanical guard: fail CI if auth routes reintroduce
 * domainSchema.parse(rawJson) while handling Turnstile.
 *
 * Production bug class: client posts turnstileToken + domain fields;
 * .strict() domain schema rejects the token → "Invalid request".
 *
 * Required pattern: parseAuthDomainBody / splitAuthRequestBody before domain parse.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { westaraAppRoot } from "@/lib/monorepo-root";

const ROOT = westaraAppRoot();
const API_ROOT = path.join(ROOT, "app", "api");

function walkTsFiles(dir: string, out: string[] = []): string[] {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of entries) {
    if (name === "node_modules" || name === ".next") continue;
    const full = path.join(dir, name);
    let st: ReturnType<typeof statSync>;
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      walkTsFiles(full, out);
      continue;
    }
    if (
      (name.endsWith(".ts") || name.endsWith(".tsx")) &&
      !name.endsWith(".test.ts") &&
      !name.endsWith(".test.tsx")
    ) {
      out.push(full);
    }
  }
  return out;
}

describe("auth request body transport/domain guard", () => {
  it("routes that assert Turnstile must strip transport via shared helper", () => {
    const files = walkTsFiles(API_ROOT);
    expect(files.length).toBeGreaterThan(10);

    const offenders: string[] = [];

    for (const file of files) {
      const src = readFileSync(file, "utf8");
      if (!src.includes("assertTurnstileToken")) continue;

      const usesHelper =
        src.includes("parseAuthDomainBody") ||
        src.includes("splitAuthRequestBody");

      if (!usesHelper) {
        offenders.push(
          `${path.relative(ROOT, file)}: uses assertTurnstileToken without parseAuthDomainBody/splitAuthRequestBody`,
        );
      }
    }

    expect(
      offenders,
      [
        "Turnstile + .strict() domain schemas must not parse the raw JSON body.",
        "Use parseAuthDomainBody(domainSchema, raw) from lib/auth/auth-request-body-shared.ts",
        "so transport keys (turnstileToken) are stripped first.",
        "See docs/quality-gate.md § Auth request body transport fields.",
        ...offenders,
      ].join("\n"),
    ).toEqual([]);
  });

  it("register route must not parse registerSchema against raw request JSON", () => {
    const registerRoute = path.join(
      ROOT,
      "app",
      "api",
      "auth",
      "register",
      "route.ts",
    );
    const src = readFileSync(registerRoute, "utf8");

    // Forbidden: domain schema parse of unsanitized raw / request.json()
    const forbidden = [
      /registerSchema\.parse\(\s*raw\s*\)/,
      /registerSchema\.parse\(\s*await\s+request\.json\(\)/,
      /registerSchema\.safeParse\(\s*raw\s*\)/,
    ];

    const hits = forbidden.filter((re) => re.test(src)).map((re) => re.source);

    expect(
      hits,
      [
        "register route must use parseAuthDomainBody(registerSchema, raw),",
        "not registerSchema.parse(raw). Wire body includes turnstileToken.",
        ...hits,
      ].join("\n"),
    ).toEqual([]);

    expect(src).toContain("parseAuthDomainBody");
    expect(src).toContain("registerSchema");
  });
});
