/**
 * Playwright skip guard (pure). A test that calls `test.skip(condition)` at runtime
 * reports "skipped" and the run still ends green, so a required suite can lose coverage
 * silently. The reporter in `e2e/skip-guard-reporter.ts` feeds every skipped test here.
 *
 * Policy (env `E2E_SKIP_POLICY`):
 * - `fail`   — any skip that is not in ALLOWED_CI_SKIPS fails the run (ci.yml e2e-critical).
 * - `report` — list skips in the job summary and as warnings, never fail (nightly, `e2e` label).
 * - unset    — off (local runs).
 */

export type SkipPolicy = "fail" | "report" | "off";

export type SkippedTest = {
  /** Spec path relative to apps/westara, e.g. `e2e/accounts-hub-actions.spec.ts`. */
  file: string;
  line: number;
  title: string;
  reason: string;
};

export type AllowedSkip = { file: string; title: string; why: string };

/**
 * Skips that may stay in a `fail` run. Each needs a reason and an owner decision: either
 * make the test run in CI or drop its `@critical` tag. Keep this list short.
 */
// Empty since 13.12.2026: the AIS bank-connect test runs in CI against a stubbed finAPI
// (ci.yml, step "Run E2E critical").
export const ALLOWED_CI_SKIPS: readonly AllowedSkip[] = [];

export function parseSkipPolicy(raw: string | undefined): SkipPolicy {
  return raw === "fail" || raw === "report" ? raw : "off";
}

export function isAllowedSkip(
  test: Pick<SkippedTest, "file" | "title">,
  allowed: readonly AllowedSkip[] = ALLOWED_CI_SKIPS,
): boolean {
  return allowed.some((a) => a.file === test.file && a.title === test.title);
}

/** GitHub workflow-command escaping for the message part of `::warning ...::message`. */
export function escapeAnnotation(text: string): string {
  return text.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
}

/** Escaping for `file=` / `line=` properties (also `:` and `,`). */
function escapeProperty(text: string): string {
  return escapeAnnotation(text).replace(/:/g, "%3A").replace(/,/g, "%2C");
}

export type SkipVerdict = {
  /** True only for policy `fail` with at least one skip outside the allowlist. */
  fail: boolean;
  unexpected: SkippedTest[];
  allowed: SkippedTest[];
  /** `::error` / `::warning` lines for GitHub Actions (empty for policy `off`). */
  annotations: string[];
  /** Markdown for $GITHUB_STEP_SUMMARY (empty when nothing was skipped). */
  summary: string;
};

export function judgeSkips(
  skipped: readonly SkippedTest[],
  policy: SkipPolicy,
  allowedList: readonly AllowedSkip[] = ALLOWED_CI_SKIPS,
): SkipVerdict {
  const allowed = skipped.filter((t) => isAllowedSkip(t, allowedList));
  const unexpected = skipped.filter((t) => !isAllowedSkip(t, allowedList));
  if (policy === "off" || skipped.length === 0) {
    return { fail: false, unexpected, allowed, annotations: [], summary: "" };
  }
  const fail = policy === "fail" && unexpected.length > 0;
  const unexpectedSet = new Set(unexpected);
  const annotations = skipped.map((t) => {
    const isUnexpected = unexpectedSet.has(t);
    const level = fail && isUnexpected ? "error" : "warning";
    const tag = isUnexpected ? "skipped test" : "allowed skip";
    const message = `${tag}: ${t.title} (${t.reason || "no reason given"})`;
    return `::${level} file=${escapeProperty(`apps/westara/${t.file}`)},line=${t.line}::${escapeAnnotation(message)}`;
  });
  const row = (t: SkippedTest) =>
    `| \`${t.file}:${t.line}\` | ${t.title.replace(/\|/g, "\\|")} | ${(t.reason || "—").replace(/\|/g, "\\|")} |`;
  const lines = [
    `### Playwright skips (${policy})`,
    "",
    fail
      ? `**${unexpected.length} unexpected skip(s) fail this run.** Make the test run in CI, or add it to \`ALLOWED_CI_SKIPS\` in \`apps/westara/lib/quality/e2e-skip-guard-shared.ts\` with a reason.`
      : `${skipped.length} test(s) skipped; ${allowed.length} on the allowlist.`,
    "",
    "| Test | Title | Reason |",
    "| --- | --- | --- |",
    ...skipped.map(row),
    "",
  ];
  return { fail, unexpected, allowed, annotations, summary: lines.join("\n") };
}
