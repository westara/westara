import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const FUNNEL_DIR = join(__dirname, "auth-funnel-locales");
const EXPECTED = [
  "da",
  "el",
  "es",
  "fr",
  "it",
  "nl",
  "pl",
  "pt",
  "ru",
] as const;

function leafPaths(obj: unknown, prefix = ""): string[] {
  if (obj && typeof obj === "object" && !Array.isArray(obj)) {
    return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) =>
      leafPaths(v, prefix ? `${prefix}.${k}` : k),
    );
  }
  return prefix ? [prefix] : [];
}

describe("auth-funnel form packs", () => {
  it("ships all nine marketing-only locales", () => {
    const files = readdirSync(FUNNEL_DIR)
      .filter((f) => f.endsWith(".json"))
      .map((f) => f.replace(/\.json$/, ""))
      .sort();
    expect(files).toEqual([...EXPECTED].sort());
  });

  it("keeps identical key trees across form packs", () => {
    const trees = EXPECTED.map((code) => {
      const raw = JSON.parse(
        readFileSync(join(FUNNEL_DIR, `${code}.json`), "utf8"),
      ) as unknown;
      return { code, paths: leafPaths(raw).sort() };
    });
    const reference = trees[0]?.paths ?? [];
    expect(reference.length).toBeGreaterThan(50);
    for (const tree of trees) {
      expect(tree.paths, tree.code).toEqual(reference);
    }
  });

  it("includes critical conversion keys", () => {
    const es = JSON.parse(
      readFileSync(join(FUNNEL_DIR, "es.json"), "utf8"),
    ) as {
      auth: {
        login: { createAccount: string };
        signUp: { title: string };
        verifyEmail: { resend: string };
        errors: { credentialsSignin: string };
      };
      pages: { login: { title: string } };
    };
    expect(es.auth.login.createAccount.length).toBeGreaterThan(2);
    expect(es.auth.signUp.title.length).toBeGreaterThan(2);
    expect(es.auth.verifyEmail.resend.length).toBeGreaterThan(2);
    expect(es.auth.errors.credentialsSignin.length).toBeGreaterThan(10);
    expect(es.pages.login.title).toContain("Westara");
  });
});
