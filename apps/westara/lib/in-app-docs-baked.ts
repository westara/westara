/**
 * Allowlisted in-app doc bodies for Vercel serverless.
 * The `new URL` first argument must stay a string literal so Turbopack
 * copies contents.json next to this module. tsc never parses the JSON.
 */

import "server-only";

import { readFileSync } from "node:fs";

let cachedBakedDocs: Record<string, string> | null = null;

function loadBakedInAppDocs(): Record<string, string> {
  if (cachedBakedDocs) return cachedBakedDocs;
  const url = new URL(
    "../.generated/in-app-docs/contents.json",
    import.meta.url,
  );
  cachedBakedDocs = JSON.parse(readFileSync(url, "utf8")) as Record<
    string,
    string
  >;
  return cachedBakedDocs;
}

/** Lazy proxy so the ~1 MB baked docs JSON is only read/parsed when accessed. */
export const BAKED_IN_APP_DOCS: Record<string, string> = new Proxy(
  {} as Record<string, string>,
  {
    get(_target, prop) {
      return Reflect.get(loadBakedInAppDocs(), prop);
    },
    has(_target, prop) {
      return Reflect.has(loadBakedInAppDocs(), prop);
    },
    ownKeys() {
      return Reflect.ownKeys(loadBakedInAppDocs());
    },
    getOwnPropertyDescriptor(_target, prop) {
      return Reflect.getOwnPropertyDescriptor(loadBakedInAppDocs(), prop);
    },
  },
);
