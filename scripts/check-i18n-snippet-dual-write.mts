/**
 * Ensure dual-write namespaces stay aligned between messages/{locale}.json
 * and their owning namespace snippets.
 *
 * Run: pnpm i18n:check (includes this after EN/DE key parity)
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { CAPTAIN_LOCALES } from "../apps/westara/lib/i18n/config.ts";
import { WESTARA_ROOT } from "./repo-paths.mts";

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

function loadJson(path: string): Record<string, unknown> {
  return JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
}

function pickSubtree(
  root: Record<string, unknown>,
  dotted: string,
): Record<string, unknown> | null {
  const parts = dotted.split(".");
  let cur: unknown = root;
  for (const part of parts) {
    if (!cur || typeof cur !== "object" || Array.isArray(cur)) return null;
    cur = (cur as Record<string, unknown>)[part];
  }
  if (!cur || typeof cur !== "object" || Array.isArray(cur)) return null;
  return cur as Record<string, unknown>;
}

function getLeaf(root: Record<string, unknown>, dotted: string): unknown {
  const parts = dotted.split(".");
  let cur: unknown = root;
  for (const part of parts) {
    if (!cur || typeof cur !== "object" || Array.isArray(cur)) return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

function sameLeaf(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  return false;
}

/**
 * messageRoot → snippet file (under lib/i18n/namespace-snippets/).
 * Snippet may nest the root (e.g. planUpgradeRescue at top level).
 */
const DUAL_WRITE_SPECS = [
  {
    messageRoot: "instrumentSetup",
    snippetFile: (locale: string) => `budget-fleet-logbook-${locale}.json`,
    snippetRoot: "instrumentSetup",
  },
  {
    messageRoot: "bridge.charts",
    snippetFile: (locale: string) => `budget-fleet-logbook-${locale}.json`,
    snippetRoot: "bridge.charts",
  },
  {
    messageRoot: "budget.receiptSheet",
    snippetFile: (locale: string) => `budget-fleet-logbook-${locale}.json`,
    snippetRoot: "budget.receiptSheet",
  },
  {
    messageRoot: "planUpgradeRescue",
    snippetFile: (locale: string) => `plan-upgrade-rescue-${locale}.json`,
    snippetRoot: "planUpgradeRescue",
  },
  {
    messageRoot: "familyWealth",
    snippetFile: (locale: string) => `family-wealth-${locale}.json`,
    snippetRoot: "familyWealth",
  },
  {
    messageRoot: "notices",
    snippetFile: (locale: string) => `notices-${locale}.json`,
    snippetRoot: "notices",
  },
  {
    messageRoot: "whatsNew",
    snippetFile: (locale: string) => `whats-new-${locale}.json`,
    snippetRoot: "whatsNew",
  },
  {
    messageRoot: "overviewInsights",
    snippetFile: (locale: string) => `overview-insights-${locale}.json`,
    snippetRoot: "overviewInsights",
  },
  {
    messageRoot: "expense90dAudit",
    snippetFile: (locale: string) => `expense-90d-audit-${locale}.json`,
    snippetRoot: "expense90dAudit",
  },
  {
    messageRoot: "aiReadTools",
    snippetFile: (locale: string) => `ai-read-tools-${locale}.json`,
    snippetRoot: "aiReadTools",
  },
] as const;

let failed = false;

for (const locale of CAPTAIN_LOCALES) {
  const messagesPath = join(WESTARA_ROOT, "messages", `${locale}.json`);
  const messages = loadJson(messagesPath);

  for (const spec of DUAL_WRITE_SPECS) {
    const snippetPath = join(
      WESTARA_ROOT,
      "lib/i18n/namespace-snippets",
      spec.snippetFile(locale),
    );
    const snippet = loadJson(snippetPath);
    const msgTree = pickSubtree(messages, spec.messageRoot);
    const snipTree = pickSubtree(snippet, spec.snippetRoot);
    const label = `${spec.messageRoot} ↔ ${spec.snippetFile(locale)}`;

    if (!msgTree) {
      failed = true;
      console.error(
        `\n[${locale}] messages missing dual-write root: ${spec.messageRoot}`,
      );
      continue;
    }
    if (!snipTree) {
      failed = true;
      console.error(
        `\n[${locale}] snippet missing dual-write root: ${spec.snippetRoot} in ${spec.snippetFile(locale)}`,
      );
      continue;
    }

    const msgKeys = new Set(flattenKeys(msgTree));
    const snipKeys = new Set(flattenKeys(snipTree));
    const missingInSnippet = [...msgKeys].filter((k) => !snipKeys.has(k));
    const extraInSnippet = [...snipKeys].filter((k) => !msgKeys.has(k));
    if (missingInSnippet.length > 0 || extraInSnippet.length > 0) {
      failed = true;
      console.error(`\n[${locale}] dual-write key drift for ${label}:`);
      if (missingInSnippet.length > 0) {
        console.error(`  Missing in snippet (${missingInSnippet.length}):`);
        for (const key of missingInSnippet) console.error(`    - ${key}`);
      }
      if (extraInSnippet.length > 0) {
        console.error(`  Extra in snippet (${extraInSnippet.length}):`);
        for (const key of extraInSnippet) console.error(`    + ${key}`);
      }
    }

    const valueMismatches: string[] = [];
    for (const key of msgKeys) {
      if (!snipKeys.has(key)) continue;
      if (!sameLeaf(getLeaf(msgTree, key), getLeaf(snipTree, key))) {
        valueMismatches.push(key);
      }
    }
    if (valueMismatches.length > 0) {
      failed = true;
      console.error(
        `\n[${locale}] dual-write value drift for ${label} (${valueMismatches.length} keys):`,
      );
      for (const key of valueMismatches.slice(0, 40)) {
        console.error(`  ~ ${key}`);
        console.error(
          `      messages: ${JSON.stringify(getLeaf(msgTree, key))}`,
        );
        console.error(
          `      snippet:  ${JSON.stringify(getLeaf(snipTree, key))}`,
        );
      }
      if (valueMismatches.length > 40) {
        console.error(`  … and ${valueMismatches.length - 40} more`);
      }
    }
  }
}

if (failed) {
  console.error(
    "\nFix: edit snippets under lib/i18n/namespace-snippets/ (source of truth), run pnpm exec tsx scripts/merge-i18n-namespaces.mts, re-check.",
  );
  process.exit(1);
}

const roots = DUAL_WRITE_SPECS.map((s) => s.messageRoot).join(", ");
console.log(
  `i18n dual-write ok — ${roots} across ${CAPTAIN_LOCALES.length} locales`,
);
