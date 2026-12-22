import { readFileSync } from "node:fs";
import { join } from "node:path";

import { CAPTAIN_LOCALES } from "../apps/westara/lib/i18n/config.ts";
import { WESTARA_ROOT } from "./repo-paths.mts";

/** Every product locale carries exactly the English key tree. */
const messagesDir = join(WESTARA_ROOT, "messages");

function flattenKeys(value: Record<string, unknown>, prefix = ""): string[] {
  const keys: string[] = [];

  for (const [key, entry] of Object.entries(value)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (entry && typeof entry === "object" && !Array.isArray(entry)) {
      keys.push(...flattenKeys(entry as Record<string, unknown>, path));
      continue;
    }
    keys.push(path);
  }

  return keys.sort();
}

function loadMessages(locale: string) {
  const file = join(messagesDir, `${locale}.json`);
  return JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
}

const [baseLocale, ...otherLocales] = CAPTAIN_LOCALES;
const baseKeys = new Set(flattenKeys(loadMessages(baseLocale)));
let failed = false;

for (const locale of otherLocales) {
  const localeKeys = new Set(flattenKeys(loadMessages(locale)));
  const missing = [...baseKeys].filter((key) => !localeKeys.has(key));
  const extra = [...localeKeys].filter((key) => !baseKeys.has(key));

  if (missing.length > 0 || extra.length > 0) {
    failed = true;
    console.error(`\nLocale parity failed for ${locale}:`);
    if (missing.length > 0) {
      console.error(`  Missing (${missing.length}):`);
      for (const key of missing) console.error(`    - ${key}`);
    }
    if (extra.length > 0) {
      console.error(`  Extra (${extra.length}):`);
      for (const key of extra) console.error(`    + ${key}`);
    }
  }
}

if (failed) {
  process.exit(1);
}

console.log(
  `i18n parity ok — ${baseKeys.size} keys across ${CAPTAIN_LOCALES.length} locales`,
);
