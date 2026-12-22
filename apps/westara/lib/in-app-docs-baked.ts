/**
 * Allowlisted in-app doc bodies for Vercel serverless.
 * The `new URL` first argument must stay a string literal so Turbopack
 * copies contents.json next to this module. tsc never parses the JSON.
 */

import "server-only";

import { readFileSync } from "node:fs";

function loadBakedInAppDocs(): Record<string, string> {
  const url = new URL(
    "../.generated/in-app-docs/contents.json",
    import.meta.url,
  );
  return JSON.parse(readFileSync(url, "utf8")) as Record<string, string>;
}

export const BAKED_IN_APP_DOCS: Record<string, string> = loadBakedInAppDocs();
