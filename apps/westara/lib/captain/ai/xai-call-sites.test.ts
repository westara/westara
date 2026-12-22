/**
 * Mechanical guard for xAI data retention: every Grok call goes through
 * `createCaptainXaiProvider` (which forces `store:false`, see xai-client.ts)
 * AND passes `buildXaiProviderOptions(...)` (`{ xai: { store: false } }`).
 * A new call site must be added here and to the per-path tests.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { westaraAppRoot } from "@/lib/monorepo-root";

const ROOT = westaraAppRoot();
const SCAN_DIRS = ["app", "components", "hooks", "lib", "providers"] as const;

const XAI_CALL_SITES = [
  "lib/captain/ai/ai-chat-stream.ts",
  "lib/captain/ai/ai-insights.ts",
  "lib/captain/ai/ai-intelligence-budget.ts",
  "lib/captain/ai/ai-intelligence-stock.ts",
  "lib/captain/ai/bank-csv-analyze.ts",
  "lib/captain/ai/overview-insights-phrasing.ts",
  "lib/captain/bank-ais/bank-ais-map-suggest-grok.ts",
  "lib/captain/budget/budget-receipt-leftover.ts",
  "lib/captain/budget/budget-rules-suggest-grok.ts",
  "lib/captain/help/help-guide-ask.ts",
  "lib/captain/integrations/xai-integration.ts",
  "lib/captain/pricing/instrument-isin-suggest.ts",
].sort();

/**
 * Indirect callers of shared Grok entry points. P0 (BYOK own-data only): each
 * call must carry the scope input named by `mustPass`.
 */
const SCOPED_ENTRY_CALLERS: Record<
  string,
  { callers: readonly string[]; mustPass: RegExp }
> = {
  categorizeBankStatement: {
    callers: [
      // CSV upload (analyzeBankCsv) → aiBankAccountIncludesOtherPeople on
      // the import account; no account → others unless Solo.
      "lib/captain/ai/bank-csv-analyze.ts",
      // AIS sync auto-categorize → aiBankAccountIncludesOtherPeople.
      "lib/captain/bank-ais/bank-ais-sync-categorize.ts",
    ],
    mustPass: /includesOtherMembers/,
  },
  analyzeBankCsv: {
    // CSV upload route: the validated body carries importAccountId.
    callers: ["app/api/analyze-csv/route.ts"],
    mustPass: /parsed\.data/,
  },
};

/**
 * Scope-blind own-key lookups (BYOK first). Allowed only where the request
 * carries no household data. Everything else uses resolveXaiKeyForScope /
 * requireXaiApiKeyForScope.
 */
const SCOPE_BLIND_KEY_LOOKUPS = [
  // Connection test: fixed ping, no user data.
  "lib/captain/integrations/xai-integration.ts",
  // ISIN suggest: public instrument identity only (name/WKN), no holdings.
  "lib/captain/pricing/instrument-isin-suggest.ts",
  // Stock research: requireXaiApiKey only to classify the "no key" error
  // after resolveXaiKeyForScope returned none.
  "lib/captain/ai/ai-intelligence-stock.ts",
  // Help guide ask: the question and public guides only, no household books.
  "lib/captain/help/help-guide-ask.ts",
  // Pulse cron: isXaiConfiguredForUser pre-check only; the call itself goes
  // through generateStockIntelligence (scope-aware).
  "lib/captain/radar/watchlist-pulse-cron.ts",
].sort();

function walkSourceFiles(dir: string, out: string[] = []): string[] {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of entries) {
    if (name === "node_modules" || name === ".next" || name === ".generated") {
      continue;
    }
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      walkSourceFiles(full, out);
    } else if (/\.(ts|tsx|mts)$/.test(name) && !/\.test\.tsx?$/.test(name)) {
      out.push(full);
    }
  }
  return out;
}

const sources = SCAN_DIRS.flatMap((d) => walkSourceFiles(path.join(ROOT, d)))
  .map((full) => ({
    rel: path.relative(ROOT, full).split(path.sep).join("/"),
    text: readFileSync(full, "utf8"),
  }))
  .sort((a, b) => a.rel.localeCompare(b.rel));

describe("xAI call sites", () => {
  it("only xai-client.ts imports @ai-sdk/xai", () => {
    const importers = sources
      .filter((s) => /from\s+["']@ai-sdk\/xai["']/.test(s.text))
      .map((s) => s.rel);
    expect(importers).toEqual(["lib/captain/ai/xai-client.ts"]);
  });

  it("the call-site list is complete", () => {
    const callers = sources
      .filter(
        (s) =>
          s.rel !== "lib/captain/ai/xai-client.ts" &&
          /createCaptainXaiProvider\(/.test(s.text),
      )
      .map((s) => s.rel);
    expect(callers).toEqual(XAI_CALL_SITES);
  });

  it.each(Object.entries(SCOPED_ENTRY_CALLERS))(
    "%s callers are listed and pass the scope input",
    (entry, { callers: expected, mustPass }) => {
      const callRe = new RegExp(`\\b${entry}\\(`);
      const callers = sources
        .filter((s) => {
          const withoutDef = s.text.replace(
            new RegExp(`function\\s+${entry}\\(`, "g"),
            "",
          );
          return callRe.test(withoutDef);
        })
        .map((s) => s.rel);
      expect(callers).toEqual([...expected].sort());
      for (const rel of expected) {
        const text = sources.find((s) => s.rel === rel)?.text ?? "";
        const idx = text.search(new RegExp(`(?<!function\\s)${entry}\\(`));
        const call = text.slice(idx, idx + 2500);
        expect(call).toMatch(mustPass);
      }
    },
  );

  it("CSV upload: scope comes from the import account, Solo check without it", () => {
    const analyze = sources.find(
      (s) => s.rel === "lib/captain/ai/bank-csv-analyze.ts",
    )?.text;
    const fn = analyze?.slice(
      analyze.indexOf("export async function analyzeBankCsv("),
    );
    expect(fn).toMatch(
      /importAccountId\s*\?\s*await aiBankAccountIncludesOtherPeople\(\{[\s\S]*?hostAccountId: importAccountId,[\s\S]*?\}\)\s*:\s*await aiPersonFilterIncludesOtherPeople\(userId, \{ kind: "all" \}\);/,
    );
    expect(fn).toMatch(
      /\{\s*includesOtherMembers\s*,\s*grokLeftovers:\s*true\s*,\s*meterAnalyzeCsv:\s*true\s*\}/,
    );
    const schema =
      sources.find((s) => s.rel === "lib/validations/captain.ts")?.text ?? "";
    expect(schema).toMatch(/importAccountId: z\.string\(\)\.uuid\(\)/);
  });

  it("CSV upload: one analyze call, from the parsed file, not re-run on account change", () => {
    const clientCallers = sources
      .filter((s) => s.text.includes('"/api/analyze-csv"'))
      .map((s) => s.rel);
    expect(clientCallers).toEqual(["hooks/use-bank-csv-import-analyze.ts"]);
    const hook =
      sources.find((s) => s.rel === "hooks/use-bank-csv-import-analyze.ts")
        ?.text ?? "";
    expect(hook.match(/"\/api\/analyze-csv"/g)).toHaveLength(1);
    const start = hook.indexOf("const analyzeFromParsed = useCallback(");
    const end = hook.indexOf("const analyzeFile = useCallback(", start);
    const block = hook.slice(start, end);
    expect(block).toContain('"/api/analyze-csv"');
    expect(block).toMatch(/importAccountId: resolveBankCsvAnalyzeAccountId\(/);
    // Picker state must not feed the request or re-create the callback.
    const deps = block.slice(block.lastIndexOf("["));
    expect(deps).not.toMatch(
      /importAccountId|accountDraft|accountEdited|preferExistingAccount/,
    );
    expect(block).not.toMatch(/\b(accountDraft|selectedImportAccount)\b/);
  });

  it("rule suggestions skip the model when another member is in the set", () => {
    const text =
      sources.find(
        (s) => s.rel === "lib/captain/budget/budget-rules-suggest.ts",
      )?.text ?? "";
    const callAt = text.indexOf("proposeRulesWithGrok(");
    expect(callAt).toBeGreaterThan(0);
    expect(text.slice(0, callAt)).toMatch(/budgetRulesSuggestCallsModel\(/);
    expect(text).not.toMatch(/generateText\(/);
  });

  it("scope-blind own-key lookups only where no household data is sent", () => {
    const users = sources
      .filter(
        (s) =>
          s.rel !== "lib/captain/ai/ai-assistant.ts" &&
          /\b(requireXaiApiKey|isXaiConfiguredForUser|resolveXaiKeySource)\(/.test(
            s.text,
          ),
      )
      .map((s) => s.rel);
    expect(users).toEqual(SCOPE_BLIND_KEY_LOOKUPS);
  });

  it.each(XAI_CALL_SITES)(
    "%s passes buildXaiProviderOptions to every model call",
    (rel) => {
      const text = sources.find((s) => s.rel === rel)?.text ?? "";
      const modelCalls = text.match(/\b(generateText|streamText)\(\{/g) ?? [];
      const providerOptionProps =
        text.match(/^\s+providerOptions(,|:\s*\w+)/gm) ?? [];
      expect(modelCalls.length).toBeGreaterThan(0);
      expect(providerOptionProps.length).toBe(modelCalls.length);
      expect(text).toMatch(/buildXaiProviderOptions\(/);
      // The pre-fix pattern only sent options when reasoningEffort applied.
      expect(text).not.toMatch(/\?\s*\{\s*providerOptions/);
    },
  );
});
