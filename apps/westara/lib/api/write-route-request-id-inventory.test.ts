/**
 * Inventory guard: mutation App Router handlers should attach request ids.
 * Flags new write routes that forget resolveRequestId / mapApiError / jsonError.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const WRITE_EXPORT = /export\s+async\s+function\s+(POST|PUT|PATCH|DELETE)\b/;
const REQUEST_ID_HELPER =
  /resolveRequestId|mapApiError|jsonApiError|jsonError|jsonOk|attachRequestId/;

function walkRouteFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      out.push(...walkRouteFiles(full));
    } else if (name === "route.ts") {
      out.push(full);
    }
  }
  return out;
}

describe("write route requestId inventory", () => {
  it("every POST/PUT/PATCH/DELETE route uses a requestId helper", () => {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const apiRoot = path.resolve(here, "../../app/api");
    const missing: string[] = [];

    for (const file of walkRouteFiles(apiRoot)) {
      const text = readFileSync(file, "utf8");
      if (!WRITE_EXPORT.test(text)) continue;
      if (REQUEST_ID_HELPER.test(text)) continue;
      missing.push(path.relative(apiRoot, file));
    }

    expect(missing, `missing requestId helper:\n${missing.join("\n")}`).toEqual(
      [],
    );
  });
});
