import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { CAPTAIN_LOCALES } from "@/lib/i18n/config";

/**
 * "KI" (Künstliche Intelligenz) is German. Every other product locale says
 * "AI" (or its own term: IA, ИИ, ΤΝ …), so a standalone "KI" outside `de` is a
 * leaked German string — e.g. English "Monthly KI credits" in Ask Westara.
 */
const GERMAN_KI = /(?<![\p{L}\p{N}])KI(?![\p{L}\p{N}])/u;

const appRoot = path.resolve(__dirname, "../..");

function strings(node: unknown, key = "", out: [string, string][] = []) {
  if (typeof node === "string") out.push([key, node]);
  else if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) {
      strings(v, key ? `${key}.${k}` : k, out);
    }
  }
  return out;
}

function offenders(file: string): string[] {
  const json = JSON.parse(readFileSync(file, "utf8")) as unknown;
  return strings(json)
    .filter(([, text]) => GERMAN_KI.test(text))
    .map(
      ([key, text]) => `${path.basename(file)} ${key}: ${text.slice(0, 80)}`,
    );
}

describe("non-German messages never say “KI”", () => {
  it("pattern matches the standalone word only", () => {
    expect(GERMAN_KI.test("Monthly KI credits")).toBe(true);
    expect(GERMAN_KI.test("KI-credits")).toBe(true);
    expect(GERMAN_KI.test("Monthly AI credits")).toBe(false);
    expect(GERMAN_KI.test("KIND")).toBe(false);
    expect(GERMAN_KI.test("SKIP")).toBe(false);
  });

  it("messages/<locale>.json except de", () => {
    const locales = CAPTAIN_LOCALES.filter((locale) => locale !== "de");
    expect(locales).toHaveLength(10);
    const bad = locales.flatMap((locale) =>
      offenders(path.join(appRoot, "messages", `${locale}.json`)),
    );
    expect(bad).toEqual([]);
  });

  it("namespace snippets except *-de.json", () => {
    const dir = path.join(appRoot, "lib/i18n/namespace-snippets");
    const bad = readdirSync(dir)
      .filter((name) => name.endsWith(".json") && !name.endsWith("-de.json"))
      .flatMap((name) => offenders(path.join(dir, name)));
    expect(bad).toEqual([]);
  });
});
