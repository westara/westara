import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { CAPTAIN_LOCALES } from "@/lib/i18n/config";

/**
 * Spec §9.4 app-wide: every product locale formats numbers
 * with U+00A0 before % and € (Intl via `numberFormatLocale`), so message
 * templates must not glue `{pct}%` or put a breaking space before €.
 */
const GLUED = [/\}%/, /\} %/, /\d%/, /\} €/, /\d €/];
/** Locked legal copy (investing-principles credit, mirrors English verbatim). */
const LOCKED_KEYS = new Set(["credit", "creditShort"]);

const appRoot = path.resolve(__dirname, "../..");

function strings(node: unknown, key = "", out: [string, string][] = []) {
  if (typeof node === "string") out.push([key, node]);
  else if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) strings(v, k, out);
  }
  return out;
}

function offenders(file: string): string[] {
  const json = JSON.parse(readFileSync(file, "utf8")) as unknown;
  return strings(json)
    .filter(([key]) => !LOCKED_KEYS.has(key))
    .filter(([, text]) => GLUED.some((re) => re.test(text)))
    .map(
      ([key, text]) => `${path.basename(file)} ${key}: ${text.slice(0, 80)}`,
    );
}

describe("message templates keep U+00A0 before % and € (§9.4)", () => {
  it("messages/<locale>.json for all 11 locales", () => {
    expect(CAPTAIN_LOCALES).toHaveLength(11);
    const bad = CAPTAIN_LOCALES.flatMap((locale) =>
      offenders(path.join(appRoot, "messages", `${locale}.json`)),
    );
    expect(bad).toEqual([]);
  });

  it("namespace snippets (dual-write mirrors)", () => {
    const dir = path.join(appRoot, "lib/i18n/namespace-snippets");
    const bad = readdirSync(dir)
      .filter((name) => name.endsWith(".json"))
      .flatMap((name) => offenders(path.join(dir, name)));
    expect(bad).toEqual([]);
  });
});
