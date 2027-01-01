/**
 * Deep-merge namespace snippets into messages/{locale}.json
 * Run: pnpm exec tsx scripts/merge-i18n-namespaces.mts
 *
 * Formats each locale file IN MEMORY via the local biome binary before writing.
 * If formatting fails, nothing is written and the process exits 1.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const root = join(repoRoot, "apps", "westara");
const biomeBin = join(repoRoot, "node_modules", ".bin", "biome");

function deepMerge(
  target: Record<string, unknown>,
  source: Record<string, unknown>,
): Record<string, unknown> {
  for (const [key, value] of Object.entries(source)) {
    if (
      value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      target[key] &&
      typeof target[key] === "object" &&
      !Array.isArray(target[key])
    ) {
      deepMerge(
        target[key] as Record<string, unknown>,
        value as Record<string, unknown>,
      );
      continue;
    }
    target[key] = value;
  }
  return target;
}

/** Format JSON with local biome; never writes to disk. Throws on failure. */
function formatJsonInMemory(rawJson: string, stdinFilePath: string): string {
  if (!existsSync(biomeBin)) {
    throw new Error(
      `biome binary not found at ${biomeBin}; run pnpm install first`,
    );
  }
  try {
    const formatted = execFileSync(
      biomeBin,
      ["format", `--stdin-file-path=${stdinFilePath}`],
      {
        cwd: repoRoot,
        input: rawJson,
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
      },
    );
    return formatted.endsWith("\n") ? formatted : `${formatted}\n`;
  } catch (err) {
    const detail =
      err instanceof Error
        ? (err as Error & { stderr?: string }).stderr || err.message
        : String(err);
    throw new Error(
      `biome format failed for ${stdinFilePath}; wrote nothing.\n${detail}`,
    );
  }
}

const SNIPPET_FILES = [
  (locale: string) => `pages-common-${locale}.json`,
  (locale: string) => `budget-fleet-logbook-${locale}.json`,
  (locale: string) => `budget-subcategories-${locale}.json`,
  (locale: string) => `cash-wallet-${locale}.json`,
  (locale: string) => `auth-marketing-${locale}.json`,
  (locale: string) => `import-${locale}.json`,
  (locale: string) => `profile-${locale}.json`,
  /** MCP connector — consent screen + Connected apps. */
  (locale: string) => `mcp-${locale}.json`,
  (locale: string) => `household-${locale}.json`,
  (locale: string) => `feedback-${locale}.json`,
  /** Plan upgrade rescue cards + Bridge family-wealth copy (was messages-only). */
  (locale: string) => `plan-upgrade-rescue-${locale}.json`,
  (locale: string) => `family-wealth-${locale}.json`,
  (locale: string) => `connections-${locale}.json`,
  (locale: string) => `notices-${locale}.json`,
  (locale: string) => `whats-new-${locale}.json`,
  /** Übersicht "Neu für dich" facts, B1 lines and the Hinweise bell (P3). */
  (locale: string) => `overview-insights-${locale}.json`,
  (locale: string) => `expense-90d-audit-${locale}.json`,
  (locale: string) => `ai-read-tools-${locale}.json`,
  (locale: string) => `account-merge-${locale}.json`,
  (locale: string) => `receivables-${locale}.json`,
  (locale: string) => `kuendigen-${locale}.json`,
  (locale: string) => `account-statement-${locale}.json`,
  (locale: string) => `statement-book-${locale}.json`,
  (locale: string) => `tradingview-${locale}.json`,
  /** Rechner (account menu → Calculators): tab rail and FIRE copy. */
  (locale: string) => `calculators-${locale}.json`,
  /** Calm first screens (Ops switch): questions, sample, dashboard card. */
  (locale: string) => `calm-onboarding-${locale}.json`,
] as const;
/** Reports (incl. reports.benchmarks) + onboarding handoff live only in messages/*.json — not in this list. */

const locales = [
  "en",
  "de",
  "es",
  "fr",
  "it",
  "pt",
  "nl",
  "da",
  "pl",
  "el",
  "ru",
] as const;

/** Merge all locales in memory first; write only after every file formats cleanly. */
const pendingWrites: { path: string; contents: string }[] = [];

for (const locale of locales) {
  const messagesPath = join(root, "messages", `${locale}.json`);
  const messages = JSON.parse(readFileSync(messagesPath, "utf8")) as Record<
    string,
    unknown
  >;

  for (const snippetFile of SNIPPET_FILES) {
    const snippetPath = join(
      root,
      "lib/i18n/namespace-snippets",
      snippetFile(locale),
    );
    if (!existsSync(snippetPath)) {
      continue;
    }
    const snippet = JSON.parse(readFileSync(snippetPath, "utf8")) as Record<
      string,
      unknown
    >;

    if (snippet.nav && messages.nav) {
      deepMerge(
        messages.nav as Record<string, unknown>,
        snippet.nav as Record<string, unknown>,
      );
      delete snippet.nav;
    }

    deepMerge(messages, snippet);
    console.log(`Merged ${snippetFile(locale)} → messages/${locale}.json`);
  }

  const raw = `${JSON.stringify(messages, null, 2)}\n`;
  const stdinFilePath = `apps/westara/messages/${locale}.json`;
  let formatted: string;
  try {
    formatted = formatJsonInMemory(raw, stdinFilePath);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
  pendingWrites.push({ path: messagesPath, contents: formatted });
}

for (const { path, contents } of pendingWrites) {
  writeFileSync(path, contents, "utf8");
}
